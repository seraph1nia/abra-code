import { workGraphAt } from "../helpers/work-database.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { Queries } from "../../src/workflow/queries.ts";
import { Git } from "../../src/git/repository.ts";
import { ProcessRunner } from "../../src/process.ts";
import { checkpointMatchesForm } from "../../src/web/form-binding.ts";
import { Form } from "@opencode/schema/form";
import assert from "node:assert/strict";
import { test, type TestContext } from "vite-plus/test";
import { fixtureConfig, FakeRuntime, FakeSpec } from "../fixtures.ts";
import { run } from "../effects.ts";
import * as Id from "@abracode/contracts/identities";
const supervisor = Id.SessionId.make("ses_supervisor");

async function checkpointFixture(t: TestContext, root: string) {
  const git = new Git(new ProcessRunner());
  const directory = Id.AbsolutePath.make(root);
  const change = Id.ChangeName.make("work-one");
  const commit = Id.Commit.make("a".repeat(40));
  const approval = {
    kind: "merge" as const,
    fingerprint: commit,
    form_id: Id.FormId.make("frm_checkpoint"),
    session_id: supervisor,
  };
  const { records, execution } = await retainedExecution({
    current_phase: "awaiting_merge",
    object_directory: directory,
    base_commit: commit,
    target_branch: Id.BranchName.make("main"),
    openspec_change: change,
    plan_fingerprint: Id.Fingerprint.make(commit),
    delivered_commit: commit,
    approval_receipts: [approval],
  });
  const config = await run(fixtureConfig(root));
  const queries = new Queries(
    config,
    records,
    (await workGraphAt(t)).graph,
    new FakeSpec(),
    git,
    new FakeRuntime(git),
  );
  return { records, execution, git, queries, approval };
}

test("merge checkpoint does not authorize another delivered-content identity", async (t) => {
  const root = "/fixture";
  const f = await checkpointFixture(t, root);
  let { execution: retained, approval } = f;
  assert.equal((await run(f.queries.checkpoint(supervisor, approval.form_id))).active, true);
  retained = { ...retained, delivered_commit: Id.Commit.make("f".repeat(40)) };
  await run(f.records.save(retained));
  assert.equal((await run(f.queries.checkpoint(supervisor, approval.form_id))).active, false);
  assert.equal(
    (await run(f.records.execution(retained.issue_id)))!.approval_receipts.find(
      (receipt) => receipt.form_id === approval.form_id,
    )?.authorized_at,
    undefined,
  );
});

test("native form metadata cannot bind stale plan/merge, decision or finishing targets", () => {
  const form: Form.Info = {
    id: Form.ID.make("frm_native"),
    sessionID: supervisor,
    title: "Native checkpoint",
    fields: [{ type: "boolean", key: "authorize", title: "Authorize", default: false }],
    metadata: {
      source: "abracode",
      fingerprint: "content-one",
      decision_identity: "task:0:decision",
      finishing_target: "target-one",
    },
  };
  assert.equal(checkpointMatchesForm(form, { active: true, fingerprint: "content-one" }), true);
  assert.equal(checkpointMatchesForm(form, { active: true, fingerprint: "content-two" }), false);
  assert.equal(checkpointMatchesForm(form, { active: true, identity: "task:1:decision" }), false);
  assert.equal(
    checkpointMatchesForm(form, {
      active: true,
      identity: "task:0:decision",
      finishing_target: "target-two",
    }),
    false,
  );
  assert.equal(checkpointMatchesForm(form, { active: false, fingerprint: "content-one" }), false);
  assert.equal(
    checkpointMatchesForm(form, {
      active: true,
      identity: "task:0:decision",
      finishing_target: "target-one",
    }),
    true,
  );
  assert.equal(
    checkpointMatchesForm(
      { id: form.id, sessionID: form.sessionID, title: form.title, fields: form.fields },
      { active: true, fingerprint: "content-one" },
    ),
    false,
  );
});
