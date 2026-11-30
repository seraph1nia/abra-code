import * as Id from "@abracode/contracts/identities";
import { CrewError } from "../../src/domain.ts";
import { run } from "../effects.ts";
import { Effect } from "effect";
import { test } from "vite-plus/test";
import assert from "node:assert/strict";

import { fixture } from "../fixtures.ts";
import { Visibility } from "../../src/visibility/read-model.ts";

test("binding summaries resolve off-page retained tasks without fleet, worker or planning reads", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  for (let i = 0; i < 55; i++) {
    const id = Id.IssueId.make(`abra-closed-${String(i).padStart(2, "0")}`);
    f.seed.named(id);
    f.seed.close(id);
  }
  const view = new Visibility(f.controller);
  assert.equal(
    (await run(view.snapshot())).work.some((row) => row.issue_id === "abra-closed-54"),
    false,
  );
  let unrelated = 0;
  const forbidden = () => {
    unrelated++;
    return Effect.fail(new CrewError("TEST", "Unrelated read"));
  };
  f.controller.queries.ready = forbidden;
  f.controller.queries.supervisionAggregate = forbidden;
  f.controller.queries.inspectWorker = forbidden;
  f.controller.queries.planDocuments = forbidden;
  const id = Id.IssueId.make("abra-closed-54"),
    missing = Id.IssueId.make("abra-foreign");
  const result = await run(view.binding({ issue_ids: [id, id, missing] }));
  assert.deepEqual(
    result.work.map((row) => row.issue_id),
    [id],
  );
  assert.equal(result.work[0]!.issue_status, "closed");
  assert.deepEqual(result.coverage.unavailable_ids, [missing]);
  assert.equal(result.coverage.status, "unavailable");
  assert.deepEqual(
    result.results.map((entry) => entry.status),
    ["available", "missing"],
  );
  await run(f.controller.queries.refreshFinderReadiness());
  const all = await run(view.binding({ issue_ids: [id], include_population: true }));
  assert.deepEqual(all.capacity, {
    workers: 0,
    worker_limit: f.config.max_workers,
    retained: 0,
    retained_limit: f.config.max_executions,
    auto_schedule: f.config.auto_schedule,
    setups: [],
    setup_count: 0,
  });
  const { capacity, project_capacity, entries } = await run(
    view.find({
      repository_id: Id.RepositoryId.make("api"),
      search: "nothing-matches-this",
    }),
  );
  assert.equal(entries.length, 0);
  assert.equal(capacity?.worker_limit, f.config.max_workers);
  assert.equal(capacity?.retained, 0);
  const registered = await run(f.records.project(Id.RepositoryId.make("api")));
  assert.equal(project_capacity?.retained_limit, registered!.max_executions);
  assert.equal(all.work.length, 55);
  assert.equal(all.coverage.total, 55);
  assert.equal(unrelated, 0);
  await assert.rejects(
    run(view.binding({ issue_ids: Array.from({ length: 101 }, () => id) })),
    /binding read/,
  );
  const observe = f.controller.queries.observeTask;
  const broken = Id.IssueId.make("abra-closed-53");
  f.controller.queries.observeTask = (id, history) =>
    id === broken
      ? Effect.fail(new CrewError("STORAGE", "Unavailable retained evidence"))
      : observe(id, history);
  const partial = await run(view.binding({ issue_ids: [id, broken] }));
  assert.equal(partial.work.length, 1);
  assert.equal(partial.coverage.status, "unavailable");
  assert.deepEqual(
    partial.results.map((entry) => entry.status),
    ["available", "unavailable"],
  );
  assert.equal(f.runtime.prompts, 0);
});
