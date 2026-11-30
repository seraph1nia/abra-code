import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { Effect } from "effect";
import * as Id from "@abracode/contracts/identities";
import { run } from "../effects.ts";
import { deliveryAction } from "../../src/visibility/delivery-outcome.ts";
import { ExecutionBusy } from "../../src/workflow/operations.ts";
import { CrewError } from "../../src/domain.ts";

test("only acquisition contention becomes an unexecuted successful observation", async () => {
  const id = Id.IssueId.make("ticket");
  const reads = {
    execution: () => Effect.fail(new CrewError("READ", "unavailable")),
    issue: () => Effect.fail(new CrewError("READ", "unavailable")),
  };
  const busy = await run(deliveryAction(reads, id, "finish", Effect.fail(new ExecutionBusy(id))));
  assert.ok("category" in busy);
  assert.equal(busy.category, "operation_in_progress");
  assert.equal(busy.performed, false);
  assert.equal(busy.outcome, undefined);
  for (const code of ["LOCKED", "LOCK_ERROR", "MERGE_APPROVAL", "DELIVERY_CHANGED", "LOST"]) {
    await assert.rejects(
      run(deliveryAction(reads, id, "finish", Effect.fail(new CrewError(code, "retain failure")))),
      /retain failure/,
    );
  }
});
