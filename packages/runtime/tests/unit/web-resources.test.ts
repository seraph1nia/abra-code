import { IssueId } from "@abracode/contracts/identities";
import { CrewError } from "../../src/domain.ts";
import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Effect } from "effect";
import { fixture } from "../fixtures.ts";
import { run } from "../effects.ts";
import { resolveOwnedResource } from "../../src/web/resource-selection.ts";

test("invalid resource capabilities are rejected before any ownership read", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  let reads = 0;
  const queries = {
    issue: (id: Parameters<typeof f.controller.queries.issue>[0]) =>
      Effect.sync(() => {
        reads++;
      }).pipe(Effect.andThen(f.controller.queries.issue(id))),
    execution: f.controller.queries.execution,
    planDocument: f.controller.queries.planDocument,
    diff: f.controller.queries.diff,
  };
  for (const target of [
    { action: "run_tool", issue_id: "task-one" },
    { action: "open_task", issue_id: "task-one", callback: "approve" },
    { action: "open_task", issue_id: "task-one", section: "summary", activity: "communication" },
    { action: "open_task", issue_id: "task-one", section: "activity", activity: "execute" },
    { action: "open_changes", issue_id: "task-one", file: "../secret" },
    { action: "open_changes", issue_id: "task-one", file: "/etc/passwd" },
    { action: "open_changes", issue_id: "task-one", file: "src\\secret" },
    { action: "open_task", issue_id: "../secret" },
    { action: "open_decision", issue_id: "task-one", key: "question", generation: -1 },
    { action: "open_artifact", issue_id: "task-one", request_id: "report", hash: "latest" },
  ])
    await assert.rejects(run(resolveOwnedResource(queries, target)), /Resource selection/);
  assert.equal(reads, 0);
});

test("diff ownership errors remain refusals and owned content failures remain unavailable observations", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const id = IssueId.make("owned-diff-boundary");
  await assert.rejects(run(f.controller.queries.diff(id, "all")), { code: "ISSUE_MISSING" });
  f.seed.named(id);
  assert.deepEqual((await run(f.controller.queries.diff(id, "all"))).files, []);
  f.controller.queries.execution = () =>
    Effect.fail(new CrewError("FIXTURE_CONTENT", "Owned content temporarily unavailable"));
  const unavailable = await run(f.controller.queries.diff(id, "all"));
  assert.deepEqual(unavailable.files, []);
  assert.match(unavailable.message!, /Owned content temporarily unavailable/);
});
