import { Effect } from "effect";
import { Coordination } from "../../src/workflow/coordination.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import * as Id from "@abracode/contracts/identities";
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { run } from "../effects.ts";
import { MemoryStore, TestLocks } from "../fixtures.ts";
import { Records, removeOwnedField } from "../../src/storage/store.ts";

const originalOperation = {
  id: Id.OperationId.make("op-original"),
  generation: 0,
  fingerprint: Id.Fingerprint.make("original"),
  action: Id.OperationAction.make("advance"),
  status: "prepared" as const,
  expected: "advance execution",
  started_at: 0,
};
test("command reservations release through a native-compatible record and cannot clear a successor", async () => {
  const store = new MemoryStore();
  const write = store.set.bind(store);
  store.set = (key, value) => {
    assert.notEqual(value, null, "Native KV values are NOT NULL");
    return write(key, value);
  };
  const records = new Records(store, new Coordination(new TestLocks()));
  const reservation = {
    kind: "campaign-check" as const,
    operation_id: Id.OperationId.make("check-one"),
    campaign_id: Id.CampaignId.make("mission-one"),
    input_hash: Id.ContentHash.make("a".repeat(64)),
    name: "abra-check-one",
    repositories: [Id.RepositoryId.make("api"), Id.RepositoryId.make("sdk")],
  };
  await run(records.reserveCampaignCommand(reservation));
  assert.deepEqual(await run(records.campaignCommandReservation), reservation);
  await assert.rejects(
    run(
      records.releaseCampaignCommand({
        ...reservation,
        input_hash: Id.ContentHash.make("b".repeat(64)),
      }),
    ),
    { code: "CAMPAIGN_CHECK_IDENTITY" },
  );
  await run(records.releaseCampaignCommand(reservation));
  assert.equal(await run(records.campaignCommandReservation), undefined);
  const successor = { ...reservation, operation_id: Id.OperationId.make("check-two") };
  await run(records.reserveCampaignCommand(successor));
  await run(records.releaseCampaignCommand(reservation));
  assert.deepEqual(await run(records.campaignCommandReservation), successor);
});

test("setup owned commits preserve newer capacity and independent evidence without replacing identity", async () => {
  const f = await retainedExecution();
  const original = f.execution;
  let setup: import("../../src/domain.ts").SetupExecution = {
    ...original,
    setup: true as const,
    issue_id: Id.IssueId.make(`setup-${original.repository_id}`),
    openspec_change: "" as const,
  };
  setup = await run(f.records.create(setup));
  let stale = structuredClone(setup);
  const peer = new Records(f.records.store, f.records.coordination);
  let latest = (await run(peer.setup(setup.repository_id)))!;
  latest = { ...latest, retry_instructions: "Preserve setup recovery instructions" };
  latest = { ...latest, capacity_observed_idle: true };
  latest = await run(peer.saveSetupOwned(latest, ["retry_instructions", "capacity_observed_idle"]));
  stale = { ...stale, error_or_recovery_reason: "Delayed setup observation" };
  await assert.rejects(run(f.records.saveSetup(stale)), /revision changed/);
  stale = await run(f.records.saveSetupOwned(stale, ["error_or_recovery_reason"]));
  assert.equal(stale.retry_instructions, latest.retry_instructions);
  assert.equal(stale.capacity_observed_idle, true);
  const before = await run(f.records.store.get(Id.StorageKey.make(`setup/${setup.repository_id}`)));
  await assert.rejects(run(f.records.create(setup)), /already retained/);
  assert.deepEqual(
    await run(f.records.store.get(Id.StorageKey.make(`setup/${setup.repository_id}`))),
    before,
  );
});

test("preparing a new operation preserves concurrent evidence and rejects the displaced owner", async () => {
  const f = await retainedExecution({ operation: originalOperation });
  let e = f.execution;
  const displaced = structuredClone(e);
  await run(
    f.records.update(e.issue_id, (current) => ({
      ...current,
      retry_instructions: "New independent evidence",
    })),
  );
  const operation = {
    ...e.operation!,
    id: Id.OperationId.make("op-current-owner"),
    status: "prepared" as const,
  };
  e = await run(f.records.beginOperation(e, operation));
  assert.equal(e.retry_instructions, "New independent evidence");
  assert.equal(e.operation!.id, operation.id);
  const before = await run(f.records.store.get(Id.StorageKey.make(`execution/${e.issue_id}`)));
  const callerBefore = structuredClone(displaced);
  await assert.rejects(
    run(
      f.records.beginOperation(displaced, {
        ...operation,
        id: Id.OperationId.make("op-displaced-owner"),
      }),
    ),
    /superseded/,
  );
  assert.deepEqual(displaced, callerBefore);
  assert.deepEqual(
    await run(f.records.store.get(Id.StorageKey.make(`execution/${e.issue_id}`))),
    before,
  );
});

test("stale full replacement cannot erase newer retry instructions", async () => {
  const f = await retainedExecution();
  const e = f.execution;
  let stale = (await run(f.records.execution(e.issue_id)))!;
  await run(
    f.records.update(e.issue_id, (current) => ({
      ...current,
      retry_instructions: "Retain newer instructions",
    })),
  );
  const key = Id.StorageKey.make(`execution/${e.issue_id}`);
  const before = await run(f.records.store.get(key));
  stale = { ...stale, error_or_recovery_reason: "An unrelated late observation" };
  const callerBefore = structuredClone(stale);
  await assert.rejects(
    run(f.records.save(stale)),
    (error: unknown) =>
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "STALE_REVISION",
  );
  assert.deepEqual(await run(f.records.store.get(key)), before);
  assert.deepEqual(stale, callerBefore, "Rejected replacement must not mutate its caller");
  await assert.rejects(run(f.records.commitControl(stale)), /revision changed/);
  assert.deepEqual(stale, callerBefore, "Rejected control must not advance its caller generation");
  assert.deepEqual(await run(f.records.store.get(key)), before);
  stale = await run(f.records.saveOwned(stale, ["error_or_recovery_reason"]));
  const saved = (await run(f.records.execution(e.issue_id)))!;
  assert.equal(saved.retry_instructions, "Retain newer instructions");
  assert.equal(saved.error_or_recovery_reason, "An unrelated late observation");
  stale = { ...stale, error_or_recovery_reason: undefined };
  await run(f.records.saveOwned(stale, ["error_or_recovery_reason"]));
  assert.equal((await run(f.records.execution(e.issue_id)))!.error_or_recovery_reason, undefined);
  assert.equal(
    (await run(f.records.execution(e.issue_id)))!.retry_instructions,
    "Retain newer instructions",
  );
});

test("owned updates reject replaced operations and control generations", async () => {
  const f = await retainedExecution({ operation: originalOperation });
  let e = f.execution;
  const stale = (await run(f.records.execution(e.issue_id)))!;
  e = {
    ...e,
    operation: { ...e.operation!, id: Id.OperationId.make("op-replacement"), status: "prepared" },
  };
  e = await run(f.records.save(e));
  await assert.rejects(run(f.records.saveOwned(stale, ["error_or_recovery_reason"])), /superseded/);
  const priorGeneration = (await run(f.records.execution(e.issue_id)))!;
  await run(f.records.commitControl(e));
  await assert.rejects(
    run(f.records.saveOwned(priorGeneration, ["retry_instructions"])),
    /superseded/,
  );
});

test("owned updates retain independent field deletion and future additive evidence", async () => {
  const f = await retainedExecution();
  let e = f.execution;
  e = { ...e, retry_instructions: "Old instructions" };
  e = await run(f.records.save(e));
  let stale = (await run(f.records.execution(e.issue_id)))!;
  await run(
    f.records.update(e.issue_id, (current) => {
      current = { ...current, retry_instructions: undefined };
      return current;
    }),
  );
  const key = Id.StorageKey.make(`execution/${e.issue_id}`);
  await run(
    f.records.store.set(key, {
      ...((await run(f.records.store.get(key))) as object),
      future_additive_evidence: { retained: true },
    }),
  );
  stale = { ...stale, error_or_recovery_reason: "Late owned error" };
  await run(f.records.saveOwned(stale, ["error_or_recovery_reason"]));
  const raw = (await run(f.records.store.get(key))) as Record<string, unknown>;
  assert.equal("retry_instructions" in raw, false);
  assert.deepEqual(raw.future_additive_evidence, { retained: true });
});

test("owned patches preserve extensions and refuse stale or invalid writes without changing the caller", async () => {
  const { records, execution: e } = await retainedExecution({ operation: originalOperation });
  const key = Id.StorageKey.make(`execution/${e.issue_id}`);
  const original = structuredClone(e);
  await run(records.store.set(key, { ...e, retry_instructions: "clear me", future_field: 42 }));
  let saved = await run(
    records.commitOwned(structuredClone(e), {
      retry_instructions: removeOwnedField,
      error_or_recovery_reason: "owned",
    }),
  );
  assert.equal(saved.retry_instructions, undefined);
  assert.equal(saved.error_or_recovery_reason, "owned");
  assert.equal(Reflect.get((await run(records.store.get(key))) as object, "future_field"), 42);
  saved = await run(records.commitControl(saved));
  const before = await run(records.store.get(key));
  await assert.rejects(run(records.commitOwned(e, { retry_instructions: "stale" })), /superseded/);
  await assert.rejects(run(records.commitOwned(saved, { rounds: [{} as never] })));
  assert.deepEqual(await run(records.store.get(key)), before);
  assert.deepEqual(e, original);
});

test("independent repository instances commit disjoint owned fields from current state", async () => {
  const f = await retainedExecution();
  const initial = f.execution;
  const peer = new Records(f.records.store, f.records.coordination);
  let first = (await run(f.records.execution(initial.issue_id)))!;
  let second = (await run(peer.execution(initial.issue_id)))!;
  first = { ...first, retry_instructions: "Independent instructions" };
  second = { ...second, error_or_recovery_reason: "Independent error" };
  await Promise.all([
    run(f.records.saveOwned(first, ["retry_instructions"])),
    run(peer.saveOwned(second, ["error_or_recovery_reason"])),
  ]);
  const result = (await run(peer.execution(initial.issue_id)))!;
  assert.equal(result.retry_instructions, "Independent instructions");
  assert.equal(result.error_or_recovery_reason, "Independent error");
});

test("owned finishing receipts survive concurrent observations without dropping newer questions", async () => {
  const f = await retainedExecution({
    apply_session_id: Id.SessionId.make("ses_apply"),
    delivered_commit: Id.Commit.make("a".repeat(40)),
  });
  let e = f.execution;
  const key = Id.ObligationKey.make("concurrent-question");
  await run(
    f.records.update(e.issue_id, (current) => ({
      ...current,
      decisions: [
        ...(current.decisions ?? []),
        {
          schema_version: 1,
          generation: current.control_generation,
          key,
          scope: "finishing",
          question: "Preserve this independent question",
          owner: "user",
          session_id: "controller",
          status: "open",
          opened_at: 0,
        },
      ],
      finishing: { ...current.finishing, schema_version: 1, current_question: key },
    })),
  );
  e = {
    ...e,
    finishing: {
      ...e.finishing,
      schema_version: 1,
      attribution: {
        schema_version: 1,
        generation: e.control_generation,
        session_id: e.apply_session_id!,
        prompt_id: Id.MessageId.make("msg_concurrent"),
        head: e.delivered_commit!,
        fingerprint: Id.Fingerprint.make("new-evidence"),
        at: Id.timestampAt(0),
      },
    },
  };
  await run(f.records.saveFinishing(e, ["attribution"]));
  const saved = (await run(f.records.execution(e.issue_id)))!;
  assert.equal(saved.finishing!.attribution!.fingerprint, "new-evidence");
  assert.equal(saved.finishing!.current_question, key);
  assert.equal(saved.decisions!.find((d) => d.key === key)!.status, "open");
});

test("malformed finishing additions retain original evidence and cannot manufacture readiness", async () => {
  const f = await retainedExecution();
  const e = f.execution;
  const key = Id.StorageKey.make(`execution/${e.issue_id}`);
  for (const finishing of [
    { schema_version: 9 },
    { schema_version: 1, synchronization: [{}] },
    { schema_version: 1, publication: { commit: "missing-receipts" } },
    { schema_version: 1, routing: [{ status: "pending" }] },
  ]) {
    const raw = { ...((await run(f.records.store.get(key))) as object), finishing };
    await run(f.records.store.set(key, raw));
    const scan = await run(f.records.executionScan);
    assert.equal(scan.values.length, 0);
    assert.ok(scan.diagnostics.length);
    assert.deepEqual(await run(f.records.store.get(key)), raw);
  }
});

test("unversioned project and setup remain isolated and unchanged", async () => {
  const records = new Records(new MemoryStore(), new Coordination(new TestLocks()));
  const id = Id.RepositoryId.make("api");
  for (const [key, raw, read] of [
    [Id.StorageKey.make("project/api"), { id }, records.project(id).pipe(Effect.asVoid)],
    [Id.StorageKey.make("setup/api"), { repository_id: id }, records.setup(id).pipe(Effect.asVoid)],
  ] as const) {
    await run(records.store.set(key, raw));
    await assert.rejects(run(read), /Unsupported record version/);
    assert.deepEqual(await run(records.store.get(key)), raw);
  }
  assert.equal((await run(records.diagnostics)).length, 2);
});

test("durable authority cannot contradict its policy snapshot", async () => {
  const f = await retainedExecution();
  let e = f.execution;
  e = { ...e, merge_approval_required: false };
  await assert.rejects(run(f.records.save(e)), /policy snapshot/);
  assert.equal((await run(f.records.execution(e.issue_id)))!.merge_approval_required, true);
});

test("unsupported execution resources remain unavailable and byte-identical while pending preparation is valid", async () => {
  const { axFixtureEnvironment, axFixtureTask } = await import("../helpers/ax-fixture.ts");
  const f = await retainedExecution();
  const key = Id.StorageKey.make(`execution/${f.execution.issue_id}`);
  const actor = axFixtureTask();
  const assignment = {
    browser_layout: "external-v1" as const,
    actor_uid: actor.uid,
    issue_id: f.execution.issue_id,
    execution_id: f.execution.execution_id,
    generation: 0,
    session_id: Id.SessionId.make("ses_ax"),
    prompt_id: Id.MessageId.make("msg_ax"),
    role: "apply",
  };
  const route = {
    environment: axFixtureEnvironment,
    name: actor.name,
    profile_uid: actor.profile_uid,
    ax: actor.ax,
    assignment,
  };
  for (const resource of [
    { ...route, ax: undefined },
    { ...route, profile_uid: undefined },
    { ...route, template_uid: actor.uid },
    { ...route, environment: { ...axFixtureEnvironment, template: "worker-" + "a".repeat(48) } },
    { ...route, environment: { mode: "substrate", state_directory: "/fixture", template: "old" } },
  ]) {
    const raw = { ...f.execution, sandbox_actor: { current: resource, earlier: [] } };
    await run(f.records.store.set(key, raw));
    const before = JSON.stringify(await run(f.records.store.get(key)));
    const scan = await run(f.records.executionScan);
    assert.equal(scan.values.length, 0);
    assert.equal(scan.diagnostics[0].code, "invalid_record");
    assert.ok(scan.diagnostics[0].message.length < 2200);
    assert.equal(JSON.stringify(await run(f.records.store.get(key))), before);
  }
  await run(f.records.store.set(key, f.execution));
  const pending = {
    operation_id: Id.OperationId.make("pending"),
    generation: 0,
    head: Id.Commit.make("a".repeat(40)),
    name: "pending",
    state: "provisioning" as const,
  };
  await run(f.records.commitOwned(f.execution, { verifier_custody: pending }));
  await assert.rejects(
    run(
      f.records.update(f.execution.issue_id, (e) => ({
        ...e,
        verifier_custody: { ...pending, state: "active" },
      })),
    ),
  );
});
