import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileStore } from "../helpers/file-store.ts";
import { removeFixture } from "../helpers/resources.ts";
import { Records } from "../../src/storage/store.ts";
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
import { Effect } from "effect";
import {
  Authorizations,
  CheckpointEvidence,
  collectForm,
} from "../../src/workflow/authorization.ts";
import { checkpointOwner } from "../../src/workflow/checkpoint-owner.ts";
import { observeCheckpoint } from "../../src/workflow/read-model/worker-queries.ts";
import { requestDisposition, readDisposition } from "../../src/opencode/forms.ts";
import type { FinishingTarget } from "../../src/workflow/finishing/contracts.ts";
import { planningAttempt } from "../helpers/planning-attempt.ts";
import { interruptApprovalWrite } from "../helpers/retained-execution.ts";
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
  const retained = await retainedExecution({
    current_phase: "awaiting_merge",
    object_directory: directory,
    base_commit: commit,
    target_branch: Id.BranchName.make("main"),
    openspec_change: change,
    plan_fingerprint: Id.Fingerprint.make(commit),
    delivered_commit: commit,
    approval_receipts: [approval],
  });
  const storeRoot = await mkdtemp(join(tmpdir(), "abra-checkpoint-records-"));
  t.onTestFinished(() => removeFixture(storeRoot));
  const records = new Records(new FileStore(storeRoot), retained.records.coordination);
  const execution = await run(records.create(retained.execution));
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
test("the exact checkpoint response survives a routine operation change during evidence observation", async (t) => {
  const f = await checkpointFixture(t, "/fixture");
  const evidence = new CheckpointEvidence(f.git);
  const observe = evidence.observe.bind(evidence);
  evidence.observe = (...args) =>
    observe(...args).pipe(
      Effect.tap(() =>
        f.records
          .beginOperation(f.execution, {
            id: Id.OperationId.make("reconcile-current"),
            generation: f.execution.control_generation,
            fingerprint: Id.Fingerprint.make("same-checkpoint"),
            action: Id.OperationAction.make("reconcile"),
            status: "prepared",
            expected: "observe retained checkpoint",
            started_at: 0,
          })
          .pipe(Effect.orDie),
      ),
    );
  const authorization = new Authorizations(
    f.records,
    new FakeRuntime(f.git),
    evidence,
    () => Effect.void,
  );
  await run(
    authorization.reserveResponse(
      checkpointOwner(f.execution),
      supervisor,
      f.approval.form_id,
      f.approval.fingerprint,
      { authorize: true },
      false,
    ),
  );
  const current = (await run(f.records.execution(f.execution.issue_id)))!;
  assert.equal(current.operation?.id, "reconcile-current");
  assert.deepEqual(current.approval_receipts[0]!.response_intent, { authorize: true });
});

for (const authorize of [true, false])
  test(`setup ${authorize ? "approval" : "rejection"} retains exact owners and durable native collection across interrupted acknowledgement`, async (t) => {
    const f = await checkpointFixture(t, "/fixture");
    await run(f.records.commitOwned(f.execution, { approval_receipts: [] }));
    let setup = await run(f.records.create({ ...f.execution, setup: true as const }));
    const evidence = new CheckpointEvidence(f.git);
    const runtime = new FakeRuntime(f.git);
    const authorizations = new Authorizations(f.records, runtime, evidence, () => Effect.void);
    const { form_id, fingerprint } = f.approval;
    const observation = () =>
      run(observeCheckpoint({ records: f.records, checkpoints: evidence }, supervisor, form_id));
    const before = await run(f.records.export);
    const checkpoint = await observation();
    assert.equal(checkpoint.active, true);
    assert.deepEqual(checkpoint.owner, checkpointOwner(setup));
    assert.equal("issue_id" in checkpoint, false);
    assert.deepEqual(await run(f.records.export), before, "observation must not mutate records");
    const reserve = (
      response: { authorize: true } | { authorize: false; feedback: string },
      answered = false,
    ) =>
      run(
        authorizations.reserveResponse(
          checkpointOwner(setup),
          supervisor,
          form_id,
          fingerprint,
          response,
          answered,
        ),
      );
    const response = authorize
      ? { authorize: true as const }
      : { authorize: false as const, feedback: "Revise setup" };
    await reserve(response);
    await reserve(response, true);
    await assert.rejects(
      reserve(authorize ? { authorize: false, feedback: "Revise" } : { authorize: true }),
      /Another response/,
    );
    await assert.rejects(
      run(
        authorizations.reserveResponse(
          { ...checkpointOwner(setup), execution_id: Id.ExecutionId.make("replacement") },
          supervisor,
          form_id,
          fingerprint,
          { authorize: true },
          false,
        ),
      ),
      /owner changed/,
    );
    runtime.requestApproval = (_session, form) => Effect.succeed(form);
    runtime.approval = () => Effect.succeed(authorize ? "approved" : "rejected");
    setup = (await run(f.records.setup(setup.repository_id)))!;
    interruptApprovalWrite(f.records, `setup/${setup.repository_id}`, form_id);
    const collect = () =>
      run(
        collectForm(
          setup,
          new Records(f.records.store, f.records.coordination),
          runtime,
          f.approval,
          "Approve setup",
        ),
      );
    await assert.rejects(collect(), /interrupted/);
    assert.equal(
      (await run(f.records.setup(setup.repository_id)))!.approval_receipts[0]!.authorized_at,
      undefined,
    );
    const result = await collect();
    assert.equal(result.decision, authorize ? "approved" : "rejected");
    assert.ok(authorize ? result.receipt.authorized_at : result.receipt.rejected_at);
    assert.equal(result.receipt.form_id, form_id);
    assert.equal((await observation()).active, false);
    // An issue with a similar identifier cannot reserve this setup form.
    await assert.rejects(
      run(
        authorizations.reserveResponse(
          setup.issue_id,
          supervisor,
          form_id,
          fingerprint,
          { authorize: true },
          true,
        ),
      ),
      /owner changed/,
    );
  });

test("multiple issue/setup claims and changed setup generations fail closed", async (t) => {
  const f = await checkpointFixture(t, "/fixture");
  const setup = await run(f.records.create({ ...f.execution, setup: true as const }));
  const evidence = new CheckpointEvidence(f.git);
  const authorizations = new Authorizations(
    f.records,
    new FakeRuntime(f.git),
    evidence,
    () => Effect.void,
  );
  await assert.rejects(
    run(f.queries.checkpoint(supervisor, f.approval.form_id)),
    /Multiple retained owners/,
  );
  await assert.rejects(
    run(
      collectForm(
        f.execution,
        f.records,
        new FakeRuntime(f.git),
        f.approval,
        "Ambiguous checkpoint",
      ),
    ),
    /Multiple retained owners/,
  );
  await assert.rejects(
    run(
      authorizations.reserveResponse(
        checkpointOwner(setup),
        supervisor,
        f.approval.form_id,
        f.approval.fingerprint,
        { authorize: true },
        false,
      ),
    ),
    /Multiple retained owners/,
  );
  await run(f.records.commitOwned(f.execution, { approval_receipts: [] }));
  const oldOwner = checkpointOwner(setup);
  await run(
    f.records.store.set(Id.StorageKey.make(`setup/${setup.repository_id}`), {
      ...setup,
      control_generation: 1,
    }),
  );
  await assert.rejects(
    run(
      authorizations.reserveResponse(
        oldOwner,
        supervisor,
        f.approval.form_id,
        f.approval.fingerprint,
        { authorize: true },
        false,
      ),
    ),
    /owner changed/,
  );
  const currentSetup = (await run(f.records.setup(setup.repository_id)))!;
  await run(
    f.records.commitOwned(currentSetup, { delivered_commit: Id.Commit.make("e".repeat(40)) }),
  );
  await assert.rejects(
    run(
      authorizations.reserveResponse(
        checkpointOwner(currentSetup),
        supervisor,
        f.approval.form_id,
        f.approval.fingerprint,
        { authorize: true },
        false,
      ),
    ),
    /owner or target changed/,
  );
});

test("a form claimed during native answer collection cannot commit approval", async (t) => {
  const f = await checkpointFixture(t, "/fixture");
  const runtime = new FakeRuntime(f.git);
  runtime.requestApproval = (_session, form) => Effect.succeed(form);
  runtime.approval = () =>
    f.records.create({ ...f.execution, setup: true as const }).pipe(Effect.as("approved" as const));
  await assert.rejects(
    run(collectForm(f.execution, f.records, runtime, f.approval, "Changed claimant")),
    /Multiple retained owners/,
  );
  assert.equal(
    (await run(f.records.execution(f.execution.issue_id)))!.approval_receipts[0]!.authorized_at,
    undefined,
  );
  assert.equal(
    (await run(f.records.setup(f.execution.repository_id)))!.approval_receipts[0]!.authorized_at,
    undefined,
  );
});

test("native adoption producer, retained observation and browser binding share canonical target identity", async (t) => {
  const f = await checkpointFixture(t, "/fixture");
  const attempt = planningAttempt(f.execution, {
    provenance: { kind: "prospective_adoption" },
    stage: "offered",
  });
  const target: FinishingTarget = {
    schema_version: 1,
    kind: "planning_baseline_adoption",
    generation: 0,
    attempt,
  };
  const key = Id.ObligationKey.make("adopt-plan");
  const identity = Id.QuestionIdentity.make(`${f.execution.issue_id}:0:${key}`);
  const formID = Id.FormId.make("frm_adopt");
  let form: Form.Info | undefined;
  let creations = 0;
  const client = {
    session: {
      form: {
        get: () => Effect.succeed(form),
        create: (input: Form.Info) =>
          Effect.sync(() => {
            creations++;
            form = input;
            return input;
          }),
      },
    },
  };
  await run(requestDisposition(client as never, supervisor, formID, "Adopt", identity, target));
  const reordered = {
    attempt,
    generation: 0,
    kind: "planning_baseline_adoption",
    schema_version: 1,
  } as const;
  await run(
    f.records.commitOwned(f.execution, {
      decisions: [
        {
          schema_version: 1,
          key,
          generation: 0,
          scope: "Planning",
          question: "Adopt?",
          owner: "user",
          session_id: "controller",
          opened_at: 0,
          status: "open",
          form_id: formID,
          form_session: supervisor,
          finishing_target: reordered,
        },
      ],
    }),
  );
  const observed = await run(f.queries.checkpoint(supervisor, formID));
  assert.equal(checkpointMatchesForm(form!, observed), true);
  // Rediscovery of an already-issued form must use its original canonical metadata.
  await run(requestDisposition(client as never, supervisor, formID, "Adopt", identity, reordered));
  assert.equal(creations, 1);
  assert.ok(form);
  const issued = form;
  const answeredClient = {
    session: {
      form: {
        get: () =>
          Effect.succeed({
            id: issued.id,
            sessionID: issued.sessionID,
            title: issued.title,
            fields: issued.fields,
            metadata: issued.metadata,
            state: { status: "answered", answer: { action: "authorize" } },
          }),
      },
    },
  };
  assert.equal(
    (await run(readDisposition(answeredClient as never, supervisor, formID, identity, reordered)))
      .status,
    "answered",
  );
  await assert.rejects(
    run(
      readDisposition(answeredClient as never, supervisor, formID, identity, {
        ...target,
        generation: 1,
      }),
    ),
    /another target/,
  );
  const current = (await run(f.records.execution(f.execution.issue_id)))!;
  await run(f.records.commitControl(current));
  assert.equal((await run(f.queries.checkpoint(supervisor, formID))).active, false);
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

for (const authorize of [true, false])
  test(
    "a conflicting retained " +
      (authorize ? "approval" : "change request") +
      " requires a new bound decision",
    async (t) => {
      const f = await checkpointFixture(t, "/fixture");
      const runtime = new FakeRuntime(f.git);
      const auth = new Authorizations(
        f.records,
        runtime,
        new CheckpointEvidence(f.git),
        () => Effect.void,
      );
      const response = authorize
        ? { authorize: true as const }
        : { authorize: false as const, feedback: "Add the missing check." };
      await run(
        auth.reserveResponse(
          checkpointOwner(f.execution),
          supervisor,
          f.approval.form_id,
          f.approval.fingerprint,
          response,
          false,
        ),
      );
      const pending = await run(f.queries.checkpoint(supervisor, f.approval.form_id));
      assert.deepEqual("response_intent" in pending && pending.response_intent, response);
      const opposite = authorize ? "rejected" : "approved";
      runtime.requestApproval = (_session, id) => Effect.succeed(id);
      runtime.approval = (_session, id) =>
        Effect.succeed(id === f.approval.form_id ? opposite : "pending");
      const collect = async () => {
        const current = (await run(f.records.execution(f.execution.issue_id)))!;
        return run(
          collectForm(current, f.records, runtime, f.approval, "Approve the current revision"),
        );
      };
      await assert.rejects(collect(), /fresh approval/);
      const fresh = await collect();
      assert.equal(fresh.decision, "pending");
      const old = fresh.execution.approval_receipts[0]!;
      assert.equal(old.conflicting_native_answer, opposite);
      assert.deepEqual(old.response_intent, response);
      assert.equal(old.authorized_at, undefined);
      assert.equal(old.rejected_at, undefined);
      assert.notEqual(fresh.receipt.form_id, old.form_id);
      assert.equal(fresh.receipt.fingerprint, old.fingerprint);
      assert.equal((await run(f.queries.checkpoint(supervisor, old.form_id))).active, false);
      assert.equal((await collect()).receipt.form_id, fresh.receipt.form_id);
    },
  );

test("pre-upgrade plan contradiction holds the next gate and preserves the Apply assignment", async (t) => {
  const f = await checkpointFixture(t, "/fixture");
  const kind = "plan" as const;
  const fingerprint = f.execution.plan_fingerprint!;
  const old = {
    ...f.approval,
    kind,
    fingerprint,
    authorized_at: Id.timestampAt(10),
    response_intent: { authorize: false as const, feedback: "Check the scope." },
  };
  const session = Id.SessionId.make("ses_running");
  const e = await run(
    f.records.commitOwned(f.execution, {
      current_phase: "applying",
      apply_session_id: session,
      approval_receipts: [old],
    }),
  );
  const evidence = new CheckpointEvidence(f.git);
  const runtime = new FakeRuntime(f.git);
  runtime.requestApproval = (_session, id) => Effect.succeed(id);
  assert.equal(evidence.status(e, kind), "missing");
  const fresh = await run(collectForm(e, f.records, runtime, old, "Confirm the current plan"));
  assert.equal(fresh.decision, "pending");
  assert.notEqual(fresh.receipt.form_id, old.form_id);
  assert.deepEqual(fresh.execution.approval_receipts[0], old);
  assert.equal(fresh.execution.apply_session_id, session);
  runtime.forms.set(fresh.receipt.form_id, "approved");
  const settled = await run(
    collectForm(fresh.execution, f.records, runtime, old, "Confirm the current plan"),
  );
  assert.equal(evidence.status(settled.execution, kind), "approved");
  assert.equal(settled.execution.apply_session_id, session);
  assert.equal(settled.execution.current_phase, "applying");
});
