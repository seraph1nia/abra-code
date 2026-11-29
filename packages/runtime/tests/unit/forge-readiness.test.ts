import * as Id from "@abracode/contracts/identities";
import { Schema } from "effect";
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture } from "../fixtures.ts";
import { run } from "../effects.ts";
import { CheckSchema, Forge } from "../../src/git/forge.ts";
import { ProcessRunner } from "../../src/process.ts";

test("documented pending exit output decodes without error-prose parsing", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const script = join(f.root, "forge.mjs");
  const checks = [
    {
      name: "build",
      bucket: "pending",
      state: "PENDING",
      link: "",
      workflow: "CI",
      startedAt: "",
      completedAt: "",
    },
  ];
  await writeFile(
    script,
    `#!/usr/bin/env node\nprocess.stdout.write(${JSON.stringify(JSON.stringify(checks))});process.exit(8);\n`,
    { mode: 0o700 },
  );
  const p = (await run(f.records.project(Id.RepositoryId.make("api"))))!;
  assert.equal(
    (
      await run(
        new Forge(new ProcessRunner(), Id.Executable.make(script)).json(
          p,
          Schema.Array(CheckSchema),
          ["pr", "checks"],
          { allowed_exit_codes: [8] },
        ),
      )
    )[0].bucket,
    "pending",
  );
});
