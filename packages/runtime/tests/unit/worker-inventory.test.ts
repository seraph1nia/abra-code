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
