import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Schema } from "effect";
import { workspaceSearch, searchForResource } from "../src/navigation.ts";
import { ResourceSelectionSchema, type ResourceSelection } from "@abracode/contracts/web/resources";

test("resource bookmarks require typed task and change targets", () => {
  assert.deepEqual(workspaceSearch({ issue: "task-one", tab: "Diff", file: "src/main.ts" }), {});
  const communication = Schema.decodeSync(ResourceSelectionSchema)({
    action: "open_task",
    issue_id: "task-one",
    section: "activity",
    activity: "communication",
  });
  assert.equal(searchForResource(communication).tab, "Activity");
  assert.equal(searchForResource(communication).activity, "communication");
  assert.deepEqual(workspaceSearch(searchForResource(communication)).resource, communication);
  for (const target of [
    { action: "open_session", issue_id: "task-one", session_id: "ses_worker" },
    { action: "open_decision", issue_id: "task-one", key: "question", generation: 2 },
    {
      action: "open_artifact",
      issue_id: "task-one",
      request_id: "report-one",
      hash: "a".repeat(40),
    },
  ]) {
    const decoded = workspaceSearch({ resource: target }).resource as ResourceSelection;
    assert.deepEqual(decoded, target);
    assert.deepEqual(workspaceSearch(searchForResource(decoded)).resource, target);
  }
  assert.equal(
    workspaceSearch({
      resource: { action: "open_changes", issue_id: "task-one", file: "../escape" },
    }).resource,
    undefined,
  );
  assert.equal(
    workspaceSearch({ resource: { action: "approve", issue_id: "task-one" } }).resource,
    undefined,
  );
});

test("full report canvas bookmarks require an exact read-only artifact selection", () => {
  const artifact = {
    action: "open_artifact",
    issue_id: "task-one",
    request_id: "report-one",
    hash: "a".repeat(64),
  };
  const search = workspaceSearch({ resource: artifact, canvas: true });
  assert.equal(search.canvas, true);
  assert.deepEqual(search.resource, artifact);
  assert.equal(
    workspaceSearch({ issue: "task-one", tab: "Reports", canvas: true }).canvas,
    undefined,
  );
  assert.equal(
    workspaceSearch({ resource: { action: "open_task", issue_id: "task-one" }, canvas: true })
      .canvas,
    undefined,
  );
  assert.equal(workspaceSearch({ resource: artifact, canvas: "true" }).canvas, undefined);
});
