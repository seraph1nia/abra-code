import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

test("AX import tolerates an absent descriptor and acquisition validates the installed bytes", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "abra-ax-import-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const source = resolve("packages/ax");
  const staged = join(root, "ax");
  await cp(join(source, "src"), join(staged, "src"), {
    recursive: true,
    filter: (path) => !path.endsWith("ax.pb"),
  });
  await cp(join(source, "package.json"), join(staged, "package.json"));
  await symlink(join(source, "node_modules"), join(staged, "node_modules"), "dir");
  await mkdir(join(root, "node_modules"), { recursive: true });
  await symlink(
    resolve("packages/runtime/node_modules/effect"),
    join(root, "node_modules/effect"),
    "dir",
  );
  const script = join(root, "probe.mjs");
  await writeFile(
    script,
    `
import { Effect } from "effect";
import { writeFile } from "node:fs/promises";
import { connectAx } from "./ax/src/client.ts";
const failure = () => Effect.runPromise(Effect.flip(connectAx("https://127.0.0.1:30446",
  () => { throw Error("TLS must not be acquired"); })));
const missing = await failure();
await writeFile(new URL("./ax/src/protocol/ax.pb", import.meta.url), "invalid");
const malformed = await failure();
console.log(JSON.stringify([missing.code, malformed.code]));
`,
  );
  const result = await promisify(execFile)(process.execPath, ["--import", "tsx", script]);
  assert.deepEqual(JSON.parse(result.stdout), ["AX_PROTOCOL", "AX_PROTOCOL"]);
});
