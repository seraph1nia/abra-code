import { axFixtureEnvironment, axFixtureTask } from "../helpers/ax-fixture.ts";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileStore } from "../helpers/file-store.ts";
import { removeFixture } from "../helpers/resources.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Effect, Schema } from "effect";
import { test } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import { PlanningBaselines } from "../../src/workflow/planning.ts";
import {
  currentPlanning,
  planningTrees,
  PlanningSourceSchema,
} from "../../src/workflow/planning-contracts.ts";
import { Advancement } from "../../src/workflow/advancement.ts";
import { ExecutionTransitions } from "../../src/workflow/transitions.ts";
import { Records } from "../../src/storage/store.ts";
import { CrewError, type Execution } from "../../src/domain.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { planningAttempt } from "../helpers/planning-attempt.ts";
import { FakeSpec } from "../helpers/fixture-spec.ts";
import { run } from "../effects.ts";

async function fixture() {
  const head = Id.Commit.make("a".repeat(40));
  const spec = new FakeSpec();
  spec.planned = true;
  const f = await retainedExecution({
    current_phase: "planning",
    proposal_review: "supervisor",
    object_directory: Id.AbsolutePath.make("/fixture/objects"),
    base_commit: head,
    target_branch: Id.BranchName.make("main"),
    approved_plan_tree: Id.GitTree.make(head),
    openspec_schema_binding: await run(
      spec.bind({ openspec_change: Id.ChangeName.make("work-one") }),
    ),
    operation: {
      id: Id.OperationId.make("planning-operation"),
      generation: 0,
      fingerprint: Id.Fingerprint.make("c".repeat(64)),
      action: Id.OperationAction.make("replan"),
      status: "running",
      expected: "Plan",
      started_at: 0,
    },
  });
  let e = await run(
    f.records.commitOwned(f.execution, {
      sandbox_actor: {
        earlier: [],
        current: {
          name: "writer",
          profile_uid: Id.AxProfileUid.make(randomUUID()),
          ax: axFixtureTask().ax,
          environment: axFixtureEnvironment,
          assignment: {
            issue_id: f.execution.issue_id,
            execution_id: f.execution.execution_id,
            generation: 0,
            actor_uid: Id.ActorUid.make(randomUUID()),
            role: "explore",
            session_id: Id.SessionId.make("ses_explore"),
            prompt_id: Id.MessageId.make("msg_explore"),
          },
        },
      },
    }),
  );
  const project = { id: e.repository_id, delivery: e.delivery_policy };
  f.records.project = () => Effect.succeed(project as never);
  const pins = new Map<string, Id.GitTree>();
  const deltas: string[][] = [];
  const git = {
    validate: () => Effect.void,
    run: () => Effect.succeed(head),
    pinTree: (_root: string, ref: string, tree: Id.GitTree) =>
      Effect.sync(() => {
        if (pins.has(ref) && pins.get(ref) !== tree) throw Error("Pin conflict");
        pins.set(ref, tree);
      }),
    assertPinnedTree: (_root: string, ref: string, tree: Id.GitTree) =>
      pins.get(ref) === tree
        ? Effect.void
        : Effect.fail(new CrewError("PLANNING_REF", "Retained pin missing or changed")),
    planningDelta: (_root: string, before: string, after: string) =>
      Effect.sync(() => {
        deltas.push([before, after]);
      }),
  };
  const work = {
    show: () =>
      Effect.succeed({
        assignee: e.execution_id,
        status: "in_progress",
        repository_id: e.repository_id,
        workflow_policy: e.workflow_policy,
      }),
  };
  const makePlanning = (records = f.records) =>
    new PlanningBaselines({
      records,
      git,
      work,
      spec,
      assertActor: () => Effect.void,
      inspection: { validateLocations: () => Effect.succeed([]) },
      obligations: {},
    } as never);
  const planning = makePlanning();
  const transitions = new ExecutionTransitions(
    f.records,
    work as never,
    {} as never,
    f.records.coordination,
    {} as never,
    {} as never,
    {} as never,
  );
  const advancement = new Advancement({
    records: f.records,
    git,
    work,
    spec,
    planning,
    transitions,
    queries: { effectiveProject: () => Effect.succeed(project) },
    obligations: {
      recheck: (input: Execution) => Effect.succeed({ execution: input, blocked: false }),
    },
    sessions: {
      idle: () => Effect.void,
      requireCompleted: (input: Execution) => Effect.succeed({ execution: input, role: "explore" }),
    },
    corrections: { assertArchives: () => Effect.void },
    checkpoints: { plan: () => Effect.succeed(Id.Fingerprint.make("plan")) },
    proposalReviews: { reconcile: (input: Execution) => Effect.succeed(input) },
  } as never);
  const request = (id: string) => ({
    id: Id.RequestId.make(id),
    sender: Id.SessionId.make("ses_supervisor"),
  });
  return { ...f, e, head, pins, deltas, planning, advancement, project, makePlanning, request };
}

test("new planning has one tree/pin and completed Explore atomically permits a second editorial revision", async () => {
  const f = await fixture();
  const prepared = await run(
    f.planning.prepare(f.e, f.project as never, "replan", f.request("first")),
  );
  let e = prepared.execution;
  assert.equal(prepared.ready, true);
  assert.equal(planningTrees(currentPlanning(e)!.source!).length, 1);
  assert.equal(f.pins.size, 1);
  e = await run(
    f.records.commitOwned(e, {
      active_role: "explore",
      prompt_id: Id.MessageId.make("msg_explore"),
      worker_context_id: Id.MessageId.make("msg_explore"),
      explore_session_id: Id.SessionId.make("ses_explore"),
    }),
  );
  e = await run(f.planning.preparedAdmission(e, "explore"));
  const write = f.records.store.set.bind(f.records.store);
  f.records.store.set = (key, value) => {
    if (
      key.startsWith("execution/") &&
      value &&
      typeof value === "object" &&
      "current_phase" in value &&
      value.current_phase === "awaiting_plan_approval"
    ) {
      f.records.store.set = write;
      return Effect.fail(new CrewError("STORAGE", "Checkpoint interrupted"));
    }
    return write(key, value);
  };
  await assert.rejects(run(f.advancement.checkpointExecution(e)), /interrupted/);
  let retained = (await run(f.records.execution(e.issue_id)))!;
  assert.equal(retained.current_phase, "planning");
  assert.equal(currentPlanning(retained)!.stage, "planning");
  retained = await run(f.advancement.checkpointExecution(retained));
  assert.equal(retained.current_phase, "awaiting_plan_approval");
  assert.equal(currentPlanning(retained)!.stage, "planned");
  const prior = currentPlanning(retained)!;
  const second = await run(
    f.planning.prepare(retained, f.project as never, "replan", f.request("second")),
  );
  assert.equal(second.ready, true);
  assert.deepEqual(second.execution.planning!.attempts[0], prior);
  assert.equal(second.execution.planning!.attempts.length, 2);
  const retry = await run(
    f.planning.prepare(second.execution, f.project as never, "replan", f.request("second")),
  );
  assert.equal(retry.execution.planning!.attempts.length, 2);
  await run(f.records.commitControl(retry.execution));
  await assert.rejects(run(f.advancement.checkpointExecution(e)), /superseded/);
});

for (const unequal of [false, true])
  test(`reopened historical ${unequal ? "unequal" : "equal"} planning trees retain identities and required pins`, async (t) => {
    const f = await fixture();
    const attempt = planningAttempt(f.e, {
      source: {
        head: f.head,
        fingerprint: Id.Fingerprint.make("b".repeat(64)),
        index: Id.GitTree.make(f.head),
        candidate: Id.GitTree.make((unequal ? "d" : "a").repeat(40)),
      },
    });
    assert.throws(
      () =>
        Schema.decodeUnknownSync(PlanningSourceSchema)({
          ...attempt.source,
          tree: Id.GitTree.make("e".repeat(40)),
        }),
      /Cannot mix/,
    );
    const e = await run(
      f.records.commitOwned(f.e, { planning: { schema_version: 1, attempts: [attempt] } }),
    );
    for (const { ref, tree } of planningTrees(attempt.source!))
      f.pins.set(`refs/abracode/planning/${e.execution_id}/${attempt.id}/${ref}`, tree);
    const storeRoot = await mkdtemp(join(tmpdir(), "abra-planning-records-"));
    t.onTestFinished(() => removeFixture(storeRoot));
    const disk = new Records(new FileStore(storeRoot), f.records.coordination);
    await run(disk.create(e));
    const reopened = new Records(new FileStore(storeRoot), f.records.coordination);
    const planning = f.makePlanning(reopened);
    await run(planning.assertDelta((await run(reopened.execution(e.issue_id)))!));
    assert.equal(f.deltas.length, unequal ? 2 : 1);
    assert.deepEqual(currentPlanning((await run(reopened.execution(e.issue_id)))!), attempt);
    f.pins.delete([...f.pins.keys()][1]!);
    await assert.rejects(run(planning.assertDelta(e)), /pin missing/);
    assert.equal(e.openspec_schema_binding?.state, "bound");
    if (e.openspec_schema_binding?.state !== "bound") throw Error("Missing bound fixture schema");
    const changed = {
      ...e,
      openspec_schema_binding: {
        ...e.openspec_schema_binding,
        hash: Id.ContentHash.make("f".repeat(64)),
      },
    };
    await assert.rejects(run(planning.assertDelta(changed)), /binding changed/);
  });

for (const stage of ["planning", "violated"] as const)
  test(`editorial replan and checkpoint refuse an unresolved ${stage} predecessor`, async () => {
    const f = await fixture();
    const base = planningAttempt(f.e);
    const attempt = planningAttempt(f.e, {
      stage,
      ...(stage === "violated" && {
        violations: [
          {
            generation: 0,
            at: Id.timestampAt(2),
            code: "EXPLORE_SOURCE_EDIT",
            reason: "Source changed",
            source: base.source!,
          },
        ],
      }),
    });
    const e = await run(
      f.records.commitOwned(f.e, { planning: { schema_version: 1, attempts: [attempt] } }),
    );
    await assert.rejects(
      run(f.planning.prepare(e, f.project as never, "replan", f.request("replacement"))),
      /unresolved/,
    );
    if (stage === "violated")
      await assert.rejects(run(f.advancement.checkpointExecution(e)), /resolved admission/);
    assert.deepEqual(currentPlanning((await run(f.records.execution(e.issue_id)))!), attempt);
  });
