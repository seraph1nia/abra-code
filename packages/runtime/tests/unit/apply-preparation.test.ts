import { decode } from "../../src/decode.ts";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "vite-plus/test";
import { Effect, Schema } from "effect";
import { ExecutionRecordSchema } from "../../src/storage/contracts.ts";
import * as Id from "@abracode/contracts/identities";
import { CrewError, type Execution } from "../../src/domain.ts";
import { CodingChecks } from "../../src/workflow/checks.ts";
import { CheckpointEvidence } from "../../src/workflow/authorization.ts";
import { Advancement, type AdvancementDependencies } from "../../src/workflow/advancement.ts";
import { ExecutionRecovery } from "../../src/workflow/execution-recovery.ts";
import { Controller } from "../../src/workflow/controller.ts";
import { applyExecutionPatch, type ExecutionPatch } from "../../src/storage/store.ts";
import { scopeIdentity } from "../../src/work/scope.ts";
import { FakeSpec } from "../helpers/fixture-spec.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { run } from "../effects.ts";

async function fixture(
  policy: "full-openspec" | "lightweight-fix" | "research-only" = "full-openspec",
) {
  const contract = { goal: "Fix", acceptance: ["Works"], constraints: [] };
  const scope = {
    schema_version: 1 as const,
    revision: 1,
    contract,
    fingerprint: scopeIdentity(1, contract),
  };
  let tree = "tree-original",
    schemaChanged = false;
  const spec = new FakeSpec();
  spec.planned = true;
  spec.assertSchema = () =>
    schemaChanged ? Effect.fail(new CrewError("SCHEMA_DRIFT", "Schema changed")) : Effect.void;
  const git = { run: () => Effect.succeed(tree), validate: () => Effect.void };
  const fingerprint =
    policy === "full-openspec"
      ? Id.Fingerprint.make(createHash("sha256").update("work-one").update(tree).digest("hex"))
      : scope.fingerprint;
  const f = await retainedExecution({
    workflow_policy: policy,
    current_phase: "awaiting_plan_approval",
    object_directory: Id.AbsolutePath.make("/fixture/objects"),
    base_commit: Id.Commit.make("a".repeat(40)),
    target_branch: Id.BranchName.make("main"),
    approved_plan_tree: Id.GitTree.make("a".repeat(40)),
    plan_fingerprint: fingerprint,
    ...(policy !== "full-openspec" && { scope }),
    approval_receipts: [
      {
        kind: "plan",
        fingerprint,
        session_id: Id.SessionId.make("ses_supervisor"),
        form_id: Id.FormId.make("frm_approved"),
        authorized_at: Id.timestampAt(1),
      },
    ],
  });
  let current: Execution = f.execution;
  const admitted: string[] = [],
    reconciled: string[] = [],
    verified: string[] = [];
  const checks = new CodingChecks(
    f.records,
    git as never,
    spec,
    {} as never,
    f.records.coordination,
    {} as never,
    new CheckpointEvidence(git as never),
  );
  checks.verify = (e) =>
    Effect.sync(() => {
      verified.push(e.current_phase);
      return e;
    });
  const project = { id: current.repository_id, delivery: "branch" };
  const deps = {
    records: f.records,
    config: { max_workers: 2 },
    spec,
    git,
    checks,
    queries: {
      get: () => Effect.succeed(current),
      effectiveProject: () => Effect.succeed(project),
    },
    operations: {
      owned: (_id: unknown, _action: unknown, use: () => Effect.Effect<unknown>) => use(),
    },
    corrections: { assertArchives: () => Effect.void },
    sessions: {
      idle: () => Effect.void,
      validateLocations: () => Effect.void,
      requireCompleted: (e: Execution) => Effect.succeed({ execution: e }),
      launch: (e: Execution, role: string) =>
        Effect.sync(() => {
          admitted.push(role);
          return (current = {
            ...e,
            active_role: role as Execution["active_role"],
            prompt_id: Id.MessageId.make("msg_new"),
          });
        }),
      reconcile: (e: Execution) =>
        Effect.sync(() => {
          reconciled.push(e.prompt_id!);
          return { execution: e, kind: "waiting" };
        }),
      resumeSuspended: (e: Execution) => Effect.succeed({ execution: e, admitted: true }),
    },
    obligations: {
      collectPending: (e: Execution) => Effect.succeed(e),
      recheck: (e: Execution) => Effect.succeed({ execution: e, blocked: false }),
    },
    prFeedback: { poll: (e: Execution) => Effect.succeed({ execution: e }) },
    work: {
      show: () =>
        Effect.succeed({
          status: "in_progress",
          assignee: current.execution_id,
          repository_id: current.repository_id,
          workflow_policy: current.workflow_policy,
        }),
    },
    transitions: {
      move: (e: Execution, phase: Execution["current_phase"], patch: ExecutionPatch = {}) =>
        Effect.gen(function* () {
          current = yield* decode(
            ExecutionRecordSchema,
            applyExecutionPatch({ ...e, current_phase: phase }, patch),
            "Fixture phase",
          );
          return current;
        }),
      fail: (_e: Execution, error: CrewError) => Effect.fail(error),
    },
  } as unknown as AdvancementDependencies;
  const recovery = new ExecutionRecovery(deps as never);
  const advancement = new Advancement({ ...deps, recovery });
  const c = new Controller({ queries: deps.queries, execution: advancement } as never);
  return {
    ...f,
    c,
    checks,
    spec,
    admitted,
    reconciled,
    verified,
    advancement,
    set: (patch: Partial<Execution>) =>
      (current = Schema.decodeSync(ExecutionRecordSchema)({ ...current, ...patch })),
    get: () => current,
    drift: () => {
      tree = "tree-changed";
    },
    driftSchema: () => {
      schemaChanged = true;
    },
  };
}

for (const path of ["initial", "phase-recovery", "capacity-retry"] as const) {
  for (const problem of [
    "changed-plan",
    "changed-schema",
    "incomplete-plan",
    "missing-approval",
    "rejected-approval",
  ] as const)
    test(`${path} refuses ${problem} before Apply admission`, async () => {
      const f = await fixture();
      if (path !== "initial")
        f.set({
          current_phase: "applying",
          ...(path === "capacity-retry" && {
            capacity_wait: {
              role: "apply",
              reasons: ["capacity"],
              consuming: [],
              next_check_at: 0,
            },
          }),
        });
      if (problem === "changed-plan") f.drift();
      if (problem === "changed-schema") f.driftSchema();
      if (problem === "incomplete-plan") f.spec.planned = false;
      if (problem === "missing-approval") f.set({ approval_receipts: [] });
      if (problem === "rejected-approval")
        f.set({
          approval_receipts: f.get().approval_receipts.map((a) => ({
            ...a,
            authorized_at: undefined,
            rejected_at: Id.timestampAt(2),
          })),
        });
      await assert.rejects(
        run<Execution | Execution[], CrewError>(
          path === "initial"
            ? f.c.execution.advance(f.execution.issue_id)
            : f.c.execution.reconcile(f.execution.issue_id),
        ),
        /Approved planning|Schema changed|prerequisite|approval|Approval/,
      );
      assert.deepEqual(f.admitted, []);
    });
  test(`${path} admits lightweight scope without consulting OpenSpec`, async () => {
    const f = await fixture("lightweight-fix");
    f.spec.plan = () => Effect.die("Lightweight consulted OpenSpec");
    f.spec.assertSchema = () => Effect.die("Lightweight consulted OpenSpec");
    if (path !== "initial")
      f.set({
        current_phase: "applying",
        ...(path === "capacity-retry" && {
          capacity_wait: { role: "apply", reasons: ["capacity"], consuming: [], next_check_at: 0 },
        }),
      });
    await (path === "initial"
      ? run(f.c.execution.advance(f.execution.issue_id))
      : run(f.c.execution.reconcile(f.execution.issue_id)));
    assert.deepEqual(f.admitted, ["apply"]);
  });
}

test("uncertain admission and paused continuation retain the original native prompt", async () => {
  const f = await fixture("lightweight-fix");
  const session = Id.SessionId.make("ses_original"),
    prompt = Id.MessageId.make("msg_original");
  f.set({
    current_phase: "applying",
    active_role: "apply",
    apply_session_id: session,
    prompt_id: prompt,
  });
  await run(f.c.execution.reconcile(f.execution.issue_id));
  assert.deepEqual(f.reconciled, [prompt]);
  f.set({
    current_phase: "interrupted",
    stop_status: "confirmed",
    paused_session_id: session,
    resume_phase: "applying",
  });
  await run(f.c.execution.control(f.execution.issue_id, "resume"));
  assert.equal(f.get().prompt_id, prompt);
  assert.equal(f.get().apply_session_id, session);
  assert.deepEqual(f.admitted, []);
});

test("research entry preserves its own next action", async () => {
  const f = await fixture("research-only");
  await run(f.c.execution.advance(f.execution.issue_id));
  assert.deepEqual(f.admitted, ["research"]);
});

test("synchronization selects verification without an additional Apply admission", async () => {
  const f = await fixture();
  f.set({
    finishing: {
      schema_version: 1,
      synchronization: [
        {
          schema_version: 1,
          generation: 0,
          operation_id: Id.OperationId.make("sync"),
          ordinal: 1,
          input: Id.Fingerprint.make("input"),
          input_tree: Id.GitTree.make("a".repeat(40)),
          head: Id.Commit.make("a".repeat(40)),
          published: Id.Commit.make("a".repeat(40)),
          plan: f.execution.plan_fingerprint!,
          attribution: "authorized_work",
          stage: "verifying",
          admitted_at: Id.timestampAt(0),
          prior_change: f.execution.openspec_change,
          prior_approvals: [],
          worker_sessions: [],
        },
      ],
    },
  });
  await run(f.c.execution.advance(f.execution.issue_id));
  assert.deepEqual(f.admitted, []);
  assert.deepEqual(f.verified, ["verifying"]);
});

test("blocked Review waits in background, Resume retains the failed verdict, and Retry invalidates it", async () => {
  const f = await fixture();
  const review = {
    passed: false,
    findings: "Correct the in-scope parser behavior",
    scope_status: "in_scope" as const,
    fingerprint: Id.Fingerprint.make("reviewed"),
    session_id: Id.SessionId.make("ses_independent"),
    at: Id.timestampAt(1),
  };
  const id = f.execution.issue_id;
  f.set({ current_phase: "blocked", resume_phase: "verifying", review_receipt: review });
  await run(f.c.execution.reconcile(id));
  assert.equal(f.get().current_phase, "blocked");
  assert.deepEqual(f.admitted, []);
  await assert.rejects(run(f.c.execution.control(id, "resume")), { code: "REVIEW_FAILED" });
  assert.equal(f.get().review_receipt?.findings, review.findings);
  f.set({ current_phase: "blocked", resume_phase: "verifying" });
  await run(f.c.execution.control(id, "retry"));
  assert.equal(f.get().current_phase, "applying");
  assert.equal(f.get().review_receipt, undefined);
  assert.equal(f.get().retry_instructions, review.findings);
  assert.deepEqual(f.admitted, ["apply"]);
});

test("the public Retry entry point waits for confirmed stop", async () => {
  const f = await fixture();
  f.set({ current_phase: "interrupted", stop_status: "requested", resume_phase: "verifying" });
  await assert.rejects(run(f.c.execution.control(f.execution.issue_id, "retry")), {
    code: "STOP_PENDING",
  });
  assert.deepEqual(f.admitted, []);
});
