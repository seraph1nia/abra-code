import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { vi, type TestContext } from "vite-plus/test";
import { privateCommand } from "../../src/sandbox/credential-material.ts";

export async function privateIssuer(t: TestContext, mode = "direct", timeout = 15000) {
  const root = await mkdtemp(join(tmpdir(), "abra-private-issuer-"));
  const ready = join(root, "ready");
  const owner = new AbortController();
  let pending: Promise<Buffer> | undefined;
  t.onTestFinished(async () => {
    owner.abort();
    await pending?.catch(() => {});
    await rm(root, { force: true, recursive: true });
  });
  const argv = [
    process.execPath,
    fileURLToPath(new URL("./private-issuer.cjs", import.meta.url)),
    mode,
    ready,
  ];
  return {
    owner,
    ready,
    run: (signal = owner.signal) => {
      pending = privateCommand(argv, undefined, timeout, 1024, signal);
      void pending.catch(() => {});
      return pending;
    },
    started: async () => {
      let identity!: { group: number; leaf: number };
      await vi.waitFor(async () => {
        identity = JSON.parse(await readFile(ready, "utf8"));
      });
      if (mode === "descendant") {
        await vi.waitFor(() =>
          assert.throws(() => process.kill(identity.group, 0), { code: "ESRCH" }),
        );
      }
      return identity;
    },
    terminated: () => vi.waitFor(() => readFile(ready + ".term", "utf8")),
  };
}
