import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { test } from "vite-plus/test";

test("credential generations recover across concurrent processes, expiry and issuer outages", async () => {
  const { stderr } = await promisify(execFile)(
    "python3",
    ["-B", "packages/runtime/tests/helpers/credential_manager_test.py"],
    { timeout: 15000, maxBuffer: 128 * 1024 },
  );
  assert.match(stderr, /Ran 7 tests/);
  assert.match(stderr, /OK/);
});
