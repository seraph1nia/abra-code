import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdir, readFile, readlink } from "node:fs/promises";
import { once } from "node:events";
import { expect, test, vi } from "vite-plus/test";
import {
  acceptanceMarker,
  processCleanup,
  stopOwnedProcesses,
  type ProcessCleanup,
} from "./process-cleanup.ts";

async function child(marker: string | null, script: string) {
  const env = { ...process.env };
  delete env[acceptanceMarker];
  if (marker) env[acceptanceMarker] = marker;
  const spawned = spawn(process.execPath, ["-e", script], {
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const [ready] = await once(spawned.stdout!, "data");
  return { process: spawned, ready: String(ready).trim() };
}

async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exit = once(child, "exit");
  child.kill("SIGKILL");
  await exit;
}

const linux = process.platform === "linux" && ["x64", "arm64"].includes(process.arch);
async function descriptors() {
  return (
    await Promise.all(
      (await readdir("/proc/self/fd")).map((fd) => readlink("/proc/self/fd/" + fd).catch(() => "")),
    )
  ).filter((target) => target === "anon_inode:[pidfd]").length;
}
test.skipIf(!linux)(
  "pidfds clean nested/reparented children, escalate to KILL and preserve sentinels",
  async () => {
    const native = await processCleanup();
    const marker = randomUUID();
    const before = await descriptors();
    const owned = await child(
      marker,
      'process.on("SIGTERM",()=>{}); console.log("ready"); setInterval(()=>{},1000)',
    );
    const cooperative = await child(marker, 'console.log("ready");setInterval(()=>{},1000)');
    const sentinel = await child(null, 'console.log("ready");setInterval(()=>{},1000)');
    const nested = await child(
      marker,
      `
    const {spawn}=require("node:child_process");
    const child=spawn(process.execPath,["-e",'process.on("SIGTERM",()=>{});console.log(process.pid);setInterval(()=>{},1000)'],{detached:true,stdio:["ignore","pipe","ignore"]});
    child.stdout.once("data",data=>{console.log(String(data).trim());child.stdout.destroy();child.unref()});
  `,
    );
    const candidates = [
      owned.process.pid!,
      cooperative.process.pid!,
      sentinel.process.pid!,
      Number(nested.ready),
    ];
    try {
      if (nested.process.exitCode === null) await once(nested.process, "exit");
      const orphan = Number(nested.ready);
      expect(await readFile(`/proc/${orphan}/environ`, "utf8")).toContain(marker);
      expect(
        await stopOwnedProcesses(marker, native, { candidates, graceMs: 50, killMs: 2000 }),
      ).toEqual([]);
      if (owned.process.signalCode === null) await once(owned.process, "exit");
      if (cooperative.process.signalCode === null) await once(cooperative.process, "exit");
      expect(owned.process.signalCode).toBe("SIGKILL");
      expect(cooperative.process.signalCode).toBe("SIGTERM");
      expect(sentinel.process.exitCode).toBeNull();
      expect(sentinel.process.signalCode).toBeNull();
    } finally {
      await stopOwnedProcesses(marker, native, { candidates, graceMs: 0 });
      await Promise.all([
        stop(owned.process),
        stop(cooperative.process),
        stop(sentinel.process),
        stop(nested.process),
      ]);
      // Child stdio pipes may close after their exit events; pinning leaks must not accumulate.
      expect(await descriptors()).toBe(before);
      native.close();
    }
  },
);

test.skipIf(!linux)(
  "missing libraries/symbols fail preflight without allocating native resources",
  async () => {
    await expect(processCleanup("/missing/acceptance-libc.so")).rejects.toThrow();
    const { DynamicLibrary } = await import("node:ffi");
    const symbol = vi.spyOn(DynamicLibrary.prototype, "getFunction").mockImplementation(() => {
      throw Error("Missing pidfd_open symbol");
    });
    try {
      await expect(processCleanup()).rejects.toThrow(/pidfd_open/);
    } finally {
      symbol.mockRestore();
    }
  },
);

test("ownership failure never signals and releases every pinned descriptor", async () => {
  let opened = 0;
  let closed = 0;
  let signals = 0;
  const native: ProcessCleanup = {
    open() {
      opened++;
      return {
        exited: () => false,
        signal: () => {
          signals++;
        },
        close: () => {
          closed++;
        },
      };
    },
    close() {},
  };
  await expect(
    stopOwnedProcesses("fixture", native, {
      owns: async () => {
        expect(opened).toBeGreaterThan(0);
        throw Error("ownership unavailable");
      },
    }),
  ).rejects.toThrow("ownership unavailable");
  expect(closed).toBe(opened);
  expect(signals).toBe(0);
});

test.skipIf(!linux)(
  "an exited pinned process stays exited while an unrelated successor remains live",
  async () => {
    const native = await processCleanup();
    const original = await child(null, 'console.log("ready");setInterval(()=>{},1000)');
    const handle = native.open(original.process.pid!)!;
    let successor: ChildProcess | undefined;
    try {
      await stop(original.process);
      expect(handle.exited()).toBe(true);
      successor = (await child(null, 'console.log("ready");setInterval(()=>{},1000)')).process;
      handle.signal(9);
      expect(handle.exited()).toBe(true);
      expect(successor.signalCode).toBeNull();
    } finally {
      handle.close();
      if (successor) await stop(successor);
      native.close();
    }
  },
);

test("interrupted polling releases every handle and does not proceed to KILL", async () => {
  let opened = 0;
  let closed = 0;
  let signals = 0;
  const abort = new AbortController();
  const native: ProcessCleanup = {
    open() {
      opened++;
      return {
        exited: () => false,
        signal: (value) => {
          signals++;
          if (value === 15) queueMicrotask(() => abort.abort());
        },
        close: () => {
          closed++;
        },
      };
    },
    close() {},
  };
  await expect(
    stopOwnedProcesses("fixture", native, {
      candidates: [process.pid + 1, process.pid + 2],
      owns: async () => opened === 1,
      signal: abort.signal,
      graceMs: 5000,
    }),
  ).rejects.toThrow();
  expect(signals).toBe(1);
  expect(closed).toBe(opened);
});
