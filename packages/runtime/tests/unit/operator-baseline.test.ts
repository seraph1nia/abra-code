import { PolicySchema } from "@abracode/contracts/primitives";
import { repositoryReadiness } from "../../src/workflow/repository-readiness.ts";
import { axFixtureEnvironment } from "../helpers/ax-fixture.ts";
import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import { fixture, repo } from "../fixtures.ts";
import { run } from "../effects.ts";

test("an unready disposable repository explains missing checks before starting work", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const id = Id.RepositoryId.make("unready");
  const path = Id.AbsolutePath.make(await run(repo(f.root, id)));
  const registered = await run(f.onboarding.register({ id, path, verification: [] }));
  assert.match(registered.setup_blockers.join(" "), /register selected verification commands/);
  const issue = Id.IssueId.make("first-fix");
  f.seed.named(issue, id, [], { workflow_policy: "lightweight-fix" });
  const ready = (await run(f.controller.queries.ready())).find((row) => row.issue.id === issue)!;
  assert.equal(ready.eligible, false);
  assert.match(ready.blockers.join(" "), /Verification commands are missing/);
  assert.equal((await run(f.records.executions)).length, 0);
});

test("readiness separates workflow setup, unavailable evidence and capacity before intake", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const id = Id.RepositoryId.make("api");
  const original = (await run(f.records.project(id)))!;
  const project = {
    ...original,
    openspec: false,
    verification: [],
    coding_execution: axFixtureEnvironment,
  };
  const context = { declarations: { digests: new Map([[id, original.declaration_digest!]]) } };
  const query = { repository_id: id, workflow: "lightweight-fix" as const };
  const probe = async () => [
    {
      check: "writer qualification",
      ready: false,
      code: "AX_PROFILE_UNQUALIFIED",
      message: "Qualification missing.",
    },
    {
      check: "configured model service",
      ready: false,
      message: "Observation unavailable. Retry the model service.",
    },
    {
      check: "native worker capacity",
      ready: false,
      code: "AX_CAPACITY_WAIT",
      message: "Wait for a ready native worker.",
    },
  ];
  const observe = (workflow: typeof PolicySchema.Type) =>
    run(repositoryReadiness(f.config, f.records, project, { ...query, workflow }, context, probe));
  const light = await observe("lightweight-fix");
  assert.deepEqual(
    light.facts.map(({ prerequisite, status }) => [prerequisite, status]),
    [
      ["Verification commands", "blocked"],
      ["writer qualification", "blocked"],
      ["configured model service", "unavailable"],
      ["native worker capacity", "waiting"],
    ],
  );
  assert.ok(light.facts.every((fact) => fact.owner && fact.consequence && fact.next_action));
  assert.equal((await observe("research-only")).facts.length, 3);
  assert.equal((await observe("full-openspec")).facts[0]?.prerequisite, "OpenSpec configuration");
  const ready = await run(
    repositoryReadiness(
      f.config,
      f.records,
      { ...project, verification: [["npm", "test"]] },
      query,
      context,
      async () => [],
    ),
  );
  assert.deepEqual(ready.facts, []);
  assert.equal((await run(f.records.executions)).length, 0);
  assert.equal(await run(f.records.setup(id)), undefined);
  assert.deepEqual(await run(f.records.project(id)), original);
});

test("Inbox counts each bound human action once and preserves the owners of other work", async () => {
  const { operatorInbox } = await import("@abracode/contracts/visibility/attention");
  const { WorkspaceFixture } = await import("../helpers/web.ts");
  const { Form } = await import("@opencode/schema/form");
  const { Permission } = await import("@opencode/schema/permission");
  const { fleetCounts } = await import("../../src/visibility/fleet.ts");
  const source = new WorkspaceFixture();
  const work = source.value.work.work[0]!;
  const formId = Form.ID.make("frm_merge");
  const row = {
    key: "merge-approval",
    owner: "user",
    reason: "Review the candidate",
    next_action: "Review",
    title: work.title,
    issue_id: work.issue_id,
  };
  const inbox = operatorInbox({
    ...source.value,
    forms: [
      {
        active: true,
        binding: "candidate",
        form: {
          id: formId,
          sessionID: source.sessionID,
          title: "Merge",
          fields: [{ type: "boolean", key: "authorize" }],
        },
        checkpoint: { active: true, kind: "merge", issue_id: work.issue_id },
      },
    ],
    permissions: [
      {
        binding: "permissions",
        request: {
          id: Permission.ID.create(),
          sessionID: source.sessionID,
          action: "Read",
          resources: ["fixture"],
        },
      },
    ],
    work: {
      ...source.value.work,
      fleet: {
        counts: fleetCounts([]),
        total: 1,
        native_total: 0,
        native_observed: 0,
        completed_today: 0,
        day_start: Id.timestampAt(0),
        day_end: Id.timestampAt(86400000),
        timezone: "UTC",
        repositories: [],
        attention: [
          { ...row, form_id: formId },
          { ...row, key: "ci", owner: "forge" },
          { ...row, key: "lead", owner: "supervisor" },
          { ...row, key: "cleanup" },
        ],
      },
    },
  });
  assert.equal(inbox.count, 3);
  assert.deepEqual(
    inbox.human.map((r) => r.key),
    ["cleanup"],
  );
  assert.deepEqual(
    inbox.rows.map((r) => r.owner),
    ["forge", "supervisor", "user"],
  );
});
