import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { fixture } from "../fixtures.ts";
import { run } from "../effects.ts";
import { loadConfig } from "../../src/config/load.ts";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

test("legacy configuration retains its resource ceiling and validates explicit new limits", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  await writeFile(
    join(f.root, "abracode.yaml"),
    "version: 1\nmodels: { default: { providerID: fixture, id: gpt-fixture } }\nmax_workers: 3\n",
  );
  assert.equal((await run(loadConfig(f.root))).max_executions, 3);
  await writeFile(
    join(f.root, "abracode.yaml"),
    "version: 1\nmodels: { default: { providerID: fixture, id: gpt-fixture } }\nmax_workers: 3\nmax_executions: 8\n",
  );
  assert.equal((await run(loadConfig(f.root))).max_executions, 8);
  await writeFile(
    join(f.root, "abracode.yaml"),
    "version: 1\nmodels: { default: { providerID: fixture, id: gpt-fixture } }\nmax_executions: 0\n",
  );
  await assert.rejects(run(loadConfig(f.root)), /max_executions/);
});
