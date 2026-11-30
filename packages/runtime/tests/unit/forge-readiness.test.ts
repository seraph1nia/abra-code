import * as Id from "@abracode/contracts/identities";
import { Schema } from "effect";
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture } from "../fixtures.ts";
import { run } from "../effects.ts";
import { CheckSchema, Forge, type PR } from "../../src/git/forge.ts";
import { GitHubReadiness } from "../../src/git/readiness.ts";
import { forgeFixture } from "../forge.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { ProcessRunner } from "../../src/process.ts";

test("protection query-shaped responses enforce legacy method and review gates", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const p = (await run(f.records.project(Id.RepositoryId.make("api"))))!;
  const { execution } = await retainedExecution();
  const e = {
    ...execution,
    target_branch: Id.BranchName.make("main"),
    effective_policy: { ...execution.effective_policy, allow_no_checks: true },
  };
  const pr: PR = {
    url: Id.PullRequestUrl.make("https://example.invalid/fixture/api/pull/1"),
    state: "OPEN",
    headRefOid: Id.Commit.make("a".repeat(40)),
    baseRefName: e.target_branch,
    isDraft: false,
    mergeable: "MERGEABLE",
    mergeStateStatus: "CLEAN",
    reviewDecision: "APPROVED",
  };
  const remote = forgeFixture(p, () => pr);
  const readiness = new GitHubReadiness(
    new Forge(remote.runner, Id.Executable.make("fixture-forge")),
  );
  remote.config.protection = {
    requiresStatusChecks: false,
    requiresLinearHistory: false,
    requiresApprovingReviews: false,
    requiredStatusChecks: [],
  };
  assert.equal((await run(readiness.check(p, e, pr))).readiness.category, "completed");
  remote.config.protection = {
    ...(remote.config.protection as object),
    requiresLinearHistory: true,
  };
  const method = (await run(readiness.check(p, e, pr))).readiness;
  assert.equal("code" in method && method.code, "MERGE_METHOD_RESTRICTED");
  remote.config.protection = {
    requiresStatusChecks: false,
    requiresLinearHistory: false,
    requiresApprovingReviews: true,
    requiredStatusChecks: [],
  };
  pr.reviewDecision = undefined;
  const review = (await run(readiness.check(p, e, pr))).readiness;
  assert.equal("code" in review && review.code, "REVIEW_REQUIRED");
  remote.config.protection = { requiresStatusChecks: false, requiredStatusChecks: [] };
  await assert.rejects(run(readiness.check(p, e, pr)), /requiresLinearHistory/);
  remote.config.protection = null;
  assert.equal((await run(readiness.check(p, e, pr))).readiness.category, "completed");
});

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
