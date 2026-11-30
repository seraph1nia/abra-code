import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { test } from "vite-plus/test";

test("native acceptance preserves failure evidence and cleans only owned resources", async () => {
  await promisify(execFile)("python3", ["-B", "scripts/sandbox/test_acceptance.py"], {
    cwd: process.cwd(),
  });
});
