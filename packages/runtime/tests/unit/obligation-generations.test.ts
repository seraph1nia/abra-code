import { FixtureRecords } from "../helpers/fixture-records.ts";
import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Effect } from "effect";
import * as Id from "@abracode/contracts/identities";
import type { DeclaredWait } from "../../src/workflow/obligation-contracts.ts";
import { Obligations } from "../../src/workflow/obligations.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { run } from "../effects.ts";
import { supervision } from "../../src/visibility/projections.ts";
import { taskAttention } from "@abracode/contracts/visibility/attention";

test("historical waits never strand a new generation and remain inspectable after restart", async () => {
  for (const status of ["waiting", "expired", "invalid"] as const) {
    const wait: DeclaredWait = {
      schema_version: 1,
      generation: 0,
      key: Id.ObligationKey.make("previous"),
      session_id: Id.SessionId.make("ses_previous"),
      kind: "user",
      reference: Id.ObligationKey.make("question"),
      condition: "Choose scope",
      owner: "supervisor",
      expires_in_ms: 1000,
      started_at: 0,
      expires_at: 1000,
      next_check_at: 1000,
      status,
    };
    const f = await retainedExecution({ control_generation: 1, waits: [wait] });
    for (const records of [
      f.records,
      new FixtureRecords(f.records.store, f.records.coordination),
    ]) {
      const obligations = new Obligations(
        records,
        {} as never,
        {} as never,
        records.coordination,
        Id.AbsolutePath.make("/fixture"),
        {} as never,
        () => Effect.void,
        {} as never,
      );
      const observed = await run(
        obligations.recheck((await run(records.execution(f.execution.issue_id)))!),
      );
      assert.equal(observed.blocked, false, status);
      assert.deepEqual(observed.execution.waits, [wait]);
      const view = supervision("manual", observed.execution);
      assert.deepEqual(view.waits, []);
      assert.deepEqual(
        taskAttention({
          issue_id: f.execution.issue_id,
          title: "Fixture",
          priority: 4,
          issue_status: "in_progress",
          sessions: [],
          eligible: false,
          blockers: [],
          ...view,
        }),
        [],
      );
    }
    const current = await run(
      f.records.commitOwned(f.execution, { waits: [{ ...wait, generation: 1 }] }),
    );
    const obligations = new Obligations(
      f.records,
      {} as never,
      {} as never,
      f.records.coordination,
      Id.AbsolutePath.make("/fixture"),
      {} as never,
      () => Effect.void,
      {} as never,
    );
    assert.equal((await run(obligations.recheck(current))).blocked, true);
    await run(obligations.supersedeWait(current.issue_id, wait.key, 1, "Supervisor disposition"));
    assert.equal((await run(obligations.recheck(current))).blocked, false);
  }
});
