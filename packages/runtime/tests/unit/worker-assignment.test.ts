import { FixtureRecords } from "../helpers/fixture-records.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { Effect } from "effect";
import { test, vi } from "vite-plus/test";
import assert from "node:assert/strict";
import { run } from "../effects.ts";
import { SessionId } from "@abracode/contracts/identities";

test("assignment results cache a coherent revision and refresh after peer commits", async () => {
  const a = SessionId.make("ses_first"),
    b = SessionId.make("ses_peer");
  const { execution, records } = await retainedExecution({ apply_session_id: a });
  const restarted = new FixtureRecords(records.store, records.coordination);
  const scans = vi.spyOn(restarted, "executionScan", "get");
  assert.equal((await run(restarted.workerAssignment(a)))?.issue_id, execution.issue_id);
  assert.equal(scans.mock.calls.length, 1);
  assert.equal(await run(restarted.workerAssignment(b)), undefined);
  await run(records.commitOwned(execution, { apply_session_id: b }));
  assert.equal((await run(restarted.workerAssignment(b)))?.issue_id, execution.issue_id);
  assert.equal(scans.mock.calls.length, 3);
  await assert.rejects(
    run(records.commitOwned(execution, { apply_session_id: a, rounds: [{} as never] })),
  );
  assert.equal(await run(restarted.workerAssignment(a)), undefined);
  assert.equal(scans.mock.calls.length, 4);
  assert.equal((await run(restarted.workerAssignment(b)))?.apply_session_id, b);
  assert.equal(scans.mock.calls.length, 4);
});

test("assignment cache snapshots are isolated from caller mutation", async () => {
  const session = SessionId.make("ses_isolated");
  const { records } = await retainedExecution({ apply_session_id: session });
  for (let attempt = 0; attempt < 2; attempt++) {
    const observed = (await run(records.workerAssignment(session)))!;
    assert.equal(observed.current_phase, "provisioning");
    Reflect.set(observed, "current_phase", "completed");
  }
  assert.equal((await run(records.workerAssignment(session)))?.current_phase, "provisioning");
});

test("a peer commit during assignment capture retries the inventory before returning", async () => {
  const session = SessionId.make("ses_capture_race");
  const { execution, records } = await retainedExecution({ apply_session_id: session });
  const reader = new FixtureRecords(records.store, records.coordination);
  const scan = reader.executionScan;
  vi.spyOn(reader, "executionScan", "get").mockReturnValueOnce(
    scan.pipe(
      Effect.tap(() =>
        records.commitOwned(execution, { apply_session_id: SessionId.make("ses_replaced") }),
      ),
    ),
  );
  assert.equal(await run(reader.workerAssignment(session)), undefined);
});
