import { FixtureRecords } from "../helpers/fixture-records.ts";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { WebSubmissionId, IssueId } from "@abracode/contracts/identities";
import { briefingLimit } from "@abracode/contracts/visibility/briefing";
import { OperatorPresence } from "../../src/workflow/operator-presence.ts";
import { workBriefing } from "../../src/visibility/briefing.ts";
import { Coordination } from "../../src/workflow/coordination.ts";
import { FileStore } from "../helpers/file-store.ts";
import { removeFixture } from "../helpers/resources.ts";
import { fixture, TestLocks } from "../fixtures.ts";
import { run } from "../effects.ts";

test("presence survives restart, response loss and competing submissions", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "abra-presence-"));
  t.onTestFinished(() => removeFixture(root));
  const locks = new TestLocks();
  const connect = () =>
    new OperatorPresence(new FixtureRecords(new FileStore(root), new Coordination(locks)));
  const first = connect();
  const away = {
    action: "away" as const,
    expected_revision: 0,
    request_id: WebSubmissionId.make("away-one"),
  };
  const responses = await Promise.all([
    run(first.change(away)),
    run(connect().change({ ...away, request_id: WebSubmissionId.make("other-tab") })),
  ]);
  const index = responses.findIndex((v) => v.result === "applied");
  assert.notEqual(index, -1);
  assert.equal(responses[1 - index]?.result, "stale");
  const started = responses[index]!.state;
  const restarted = connect();
  assert.deepEqual(await run(restarted.current), started);
  await assert.rejects(run(restarted.interval(1)), /completed absence/);
  const returned = await run(
    restarted.change({
      action: "return",
      expected_revision: 1,
      request_id: WebSubmissionId.make("return-one"),
    }),
  );
  assert.equal(returned.state.interval?.started_at, started.interval?.started_at);
  assert.ok(returned.state.interval?.ended_at);
  const replay = await run(
    first.change({
      ...away,
      request_id: index === 0 ? away.request_id : WebSubmissionId.make("other-tab"),
    }),
  );
  assert.equal(replay.result, "replayed");
  assert.deepEqual(replay.original, started);
  assert.deepEqual(replay.state, returned.state);
  await run(restarted.change({ ...away, expected_revision: 2 }));
  assert.deepEqual(await run(connect().interval(1)), returned.state.interval);
});

test("return briefing counts only evidenced interval outcomes before truncation and preserves current work", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const presence = f.controller.presence!;
  const change = (action: "away" | "return", expected_revision: number) =>
    run(
      presence.change({
        action,
        expected_revision,
        request_id: WebSubmissionId.make(action + expected_revision),
      }),
    );
  const close = (id: string) => {
    f.seed.named(IssueId.make(id));
    f.seed.close(id);
  };
  f.seed.named(IssueId.make("still-open"));
  await change("away", 0);
  for (let i = 0; i < briefingLimit + 3; i++) close("done-" + i);
  close("undated");
  f.seed.db
    .prepare("DELETE FROM work_events WHERE kind = 'closed' AND issue_id = ?")
    .run("undated");
  await change("return", 1);
  close("later");
  f.seed.db
    .prepare("UPDATE work_events SET at = ? WHERE kind = 'closed' AND issue_id = ?")
    .run("2099-01-01T00:00:00.000Z", "later");
  const read = () => run(workBriefing(f.controller, { absence_id: 1 }));
  const first = await read();
  assert.equal(first.outcomes.total, briefingLimit + 3);
  assert.equal(first.outcomes.entries.length, briefingLimit);
  assert.ok(first.outcomes.entries.every((row) => row.issue_id.startsWith("done-")));
  assert.match(first.limitations.join(" "), /lack an evidenced closure time/);
  assert.match(first.limitations.join(" "), /Later outcomes/);
  assert.ok(first.queue.entries.some((row) => row.issue_id === "still-open"));
  assert.deepEqual((await read()).absence, first.absence);
  await change("away", 2);
  await change("return", 3);
  assert.equal((await run(workBriefing(f.controller, { absence_id: 3 }))).outcomes.total, 0);
  assert.equal((await run(workBriefing(f.controller))).outcomes.total, briefingLimit + 5);
});
