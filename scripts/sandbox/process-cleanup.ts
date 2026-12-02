import { readdir, readFile, stat } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

export const acceptanceMarker = "ABRACODE_ACCEPTANCE_RUN";
export const acceptanceCommand = "ABRACODE_ACCEPTANCE_COMMAND";

/** A pidfd pins a process even when its numeric PID is subsequently recycled. */
export interface ProcessHandle {
  exited(): boolean;
  signal(signal: 0 | 15 | 9): void;
  close(): void;
}

export interface ProcessCleanup {
  open(pid: number): ProcessHandle | null;
  close(): void;
}

/** Acceptance only. Resolve every native operation before allocating test resources. */
export async function processCleanup(library = "libc.so.6"): Promise<ProcessCleanup> {
  if (process.platform !== "linux" || !["x64", "arm64"].includes(process.arch))
    throw Error("Native acceptance requires 64-bit Linux pidfds");
  const { DynamicLibrary } = await import("node:ffi");
  const libc = new DynamicLibrary(library);
  try {
    const open = libc.getFunction("pidfd_open", {
      return: "int32",
      arguments: ["int32", "uint32"],
    });
    const signal = libc.getFunction("pidfd_send_signal", {
      return: "int32",
      arguments: ["int32", "int32", "pointer", "uint32"],
    });
    const poll = libc.getFunction("poll", {
      return: "int32",
      arguments: ["pointer", "uint64", "int32"],
    });
    const close = libc.getFunction("close", { return: "int32", arguments: ["int32"] });
    const handles = new Set<number>();
    const adapter: ProcessCleanup = {
      open(pid) {
        const fd = open(pid, 0);
        // A disappearing candidate is normal. Other failures must not hide a leak.
        if (fd < 0) return null;
        handles.add(fd);
        const live = () => {
          if (!handles.has(fd)) throw Error("Process handle is closed");
        };
        return {
          exited() {
            live();
            const descriptor = Buffer.alloc(8);
            descriptor.writeInt32LE(fd);
            descriptor.writeInt16LE(1, 4); // POLLIN
            const result = poll(descriptor, 1n, 0);
            if (result < 0) throw Error("Could not poll pinned acceptance process");
            const events = descriptor.readInt16LE(6);
            if (events & (8 | 32)) throw Error("Invalid acceptance process handle");
            return !!(events & (1 | 16));
          },
          signal(value) {
            live();
            if (signal(fd, value, null, 0) < 0 && !this.exited())
              throw Error("Could not signal pinned acceptance process");
          },
          close() {
            if (handles.delete(fd) && close(fd) < 0)
              throw Error("Could not release acceptance process handle");
          },
        };
      },
      close() {
        let failed = false;
        try {
          for (const fd of handles) {
            handles.delete(fd);
            if (close(fd) < 0) failed = true;
          }
        } finally {
          libc.close();
        }
        if (failed) throw Error("Could not release acceptance process handles");
      },
    };
    const self = adapter.open(process.pid);
    if (!self) throw Error("Native acceptance cannot acquire a stable process handle");
    try {
      self.signal(0);
      if (self.exited()) throw Error("Native acceptance process polling is unavailable");
    } finally {
      self.close();
    }
    return adapter;
  } catch (error) {
    libc.close();
    throw error;
  }
}

type Ownership = (pid: number) => Promise<boolean>;

async function marked(pid: number, marker: string, command?: string) {
  const path = `/proc/${pid}`;
  if ((await stat(path)).uid !== process.getuid!()) return false;
  const values = (await readFile(`${path}/environ`)).toString().split("\0");
  return (
    values.includes(`${acceptanceMarker}=${marker}`) &&
    (command === undefined || values.includes(`${acceptanceCommand}=${command}`))
  );
}

/** Pin before inspecting ownership; never signal a reusable PID or process group. */
export async function stopOwnedProcesses(
  marker: string,
  native: ProcessCleanup,
  options: {
    graceMs?: number;
    killMs?: number;
    signal?: AbortSignal;
    owns?: Ownership;
    candidates?: readonly number[];
    command?: string;
  } = {},
): Promise<number[]> {
  const handles: Array<{ pid: number; handle: ProcessHandle }> = [];
  let result: number[] = [];
  let failure: unknown;
  try {
    const candidates =
      options.candidates ??
      (await readdir("/proc")).filter((name) => /^\d+$/.test(name)).map(Number);
    for (const pid of candidates) {
      if (pid === process.pid) continue;
      const handle = native.open(pid);
      if (!handle) {
        // Fail closed on a still-live inaccessible candidate belonging to us.
        try {
          if ((await stat(`/proc/${pid}`)).uid === process.getuid!())
            throw Error("Could not pin acceptance process candidate");
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
        continue;
      }
      let retained = false;
      try {
        if (!(await (options.owns ?? ((id) => marked(id, marker, options.command)))(pid))) continue;
        handles.push({ pid, handle });
        retained = true;
      } catch (error) {
        if (!handle.exited()) throw error;
      } finally {
        if (!retained) handle.close();
      }
    }
    // Complete ownership inspection before signaling any candidate.
    options.signal?.throwIfAborted();
    for (const { handle } of handles) handle.signal(15);
    const wait = async (ms: number) => {
      const deadline = performance.now() + ms;
      while (handles.some(({ handle }) => !handle.exited()) && performance.now() < deadline)
        await delay(Math.min(25, Math.max(1, deadline - performance.now())), undefined, {
          signal: options.signal,
        });
      options.signal?.throwIfAborted();
    };
    await wait(options.graceMs ?? 5000);
    for (const { handle } of handles) if (!handle.exited()) handle.signal(9);
    await wait(options.killMs ?? 5000);
    result = handles.filter(({ handle }) => !handle.exited()).map(({ pid }) => pid);
  } catch (error) {
    failure = error;
  } finally {
    const releases = handles.map(({ handle }) => {
      try {
        handle.close();
        return true;
      } catch {
        return false;
      }
    });
    if (releases.includes(false))
      failure = new AggregateError(
        failure ? [failure] : [],
        "Could not release acceptance process handles",
      );
  }
  if (failure) throw failure;
  return result;
}

/** Prove ownership inspection before any acceptance allocation or state transfer. */
export async function preflightProcessCleanup(native: ProcessCleanup) {
  await stopOwnedProcesses("", native, {
    owns: async (pid) => {
      await marked(pid, "");
      return false;
    },
  });
}
