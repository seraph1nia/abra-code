import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import { readWorkerInventory } from "../../src/sandbox/inventory.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { run } from "../effects.ts";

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

import { randomUUID } from "node:crypto";
import { Provider } from "@opencode/schema/provider";
import { Model } from "@opencode/schema/model";

test("verifier custody identifies an actor even when no check receipt was committed", async () => {
  const actor = { name: "verifier-pending", uid: randomUUID(), template_uid: randomUUID() };
  const { execution } = await retainedExecution({
    configuration_snapshot: {
      digest: "fixture",
      workers: {},
      supervisor: { providerID: Provider.ID.make("fixture"), id: Model.ID.make("fixture") },
      sandbox: {
        mode: "substrate",
        state_directory: Id.AbsolutePath.make("/fixture"),
        template: "worker-" + "a".repeat(48),
      },
    },
    verifier_custody: {
      operation_id: Id.OperationId.make("verify-pending"),
      generation: 0,
      head: Id.Commit.make("a".repeat(40)),
      name: actor.name,
      state: "active",
      actor,
      error: "Identity commit and cleanup acknowledgement failed",
    },
  });
  assert.equal(execution.sandbox_checks, undefined);
  const inventory = await run(
    readWorkerInventory([], [execution], () => ({
      listWorkerPods: async () => [],
      listActorStates: async () => [{ name: actor.name, uid: actor.uid, status: "running" }],
    })),
  );
  const observed = inventory.environments[0].actors![0];
  assert.equal(observed.issue, execution.issue_id);
  assert.equal(observed.purpose, "Verification");
});
