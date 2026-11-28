import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import { captureConfiguration } from "../../src/config/snapshot.ts";
import { readWorkerInventory } from "../../src/sandbox/inventory.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { fixtureConfig } from "../helpers/fixture-repository.ts";
import { run } from "../effects.ts";

test("inventory reads shared environments once and matches live actor identities to retained work", async () => {
  const env = {
    mode: "substrate" as const,
    state_directory: Id.AbsolutePath.make("/sandbox"),
    template: "worker-" + "0".repeat(48),
  };
  const { execution } = await retainedExecution({
    configuration_snapshot: {
      ...captureConfiguration(await run(fixtureConfig("/inventory"))),
      sandbox: env,
      sandbox_session_scope: "issue",
    },
    active_role: "review",
    current_phase: "verifying",
    worktree_directory: Id.AbsolutePath.make("/fixture"),
    target_branch: Id.BranchName.make("main"),
    base_commit: Id.Commit.make("a".repeat(40)),
    plan_fingerprint: Id.Fingerprint.make("planned"),
    review_session_id: Id.SessionId.make("ses_review"),
    sandbox_actor: {
      uid: "f840be78-cc69-4bff-88f9-07439cc2c281",
      name: "owned",
      template: env.template,
      generation: 0,
    },
  });
  const actor = {
    uid: execution.sandbox_actor!.uid,
    name: "owned",
    status: "running",
    worker: "pod",
  };
  const foreign = { ...actor, uid: "f436bd84-2479-42f4-9a1f-36e4924ba731", name: "unowned" };
  let reads = 0;
  const result = await run(
    readWorkerInventory(
      [
        { id: Id.RepositoryId.make("web"), lightweight_execution: env },
        { id: execution.repository_id, coding_execution: { ...env, api_port: 18443 } },
      ],
      [execution, { ...execution, issue_id: Id.IssueId.make("done"), current_phase: "completed" }],
      () => {
        reads++;
        return {
          listActorStates: async () => [actor, foreign],
          listWorkerPods: async () => {
            throw Error("offline");
          },
        };
      },
    ),
  );
  assert.equal(reads, 1);
  const [environment] = result.environments;
  assert.deepEqual(environment.repositories, ["api", "web"]);
  assert.equal(environment.workers, null);
  assert.deepEqual(environment.actors, [
    { ...actor, issue: execution.issue_id, purpose: "Issue workspace" },
    foreign,
  ]);
  assert.deepEqual(result.assignments, [
    {
      issue: execution.issue_id,
      repository: "api",
      role: "review",
      status: "verifying",
      runtime: "Substrate",
      session: "ses_review",
    },
  ]);
  assert.ok(!JSON.stringify(result).includes(env.state_directory));
});

test("local capacity waits identify the queued role after a previous session", async () => {
  const { execution } = await retainedExecution({
    active_role: "explore",
    explore_session_id: Id.SessionId.make("ses_explore"),
    capacity_wait: { role: "apply", consuming: [], reasons: ["capacity"], next_check_at: 100 },
  });
  const result = await run(readWorkerInventory([], [execution]));
  assert.deepEqual(result.environments, []);
  assert.deepEqual(result.assignments, [
    {
      issue: execution.issue_id,
      repository: "api",
      role: "apply",
      status: "waiting for capacity",
      runtime: "Local",
    },
  ]);
});
