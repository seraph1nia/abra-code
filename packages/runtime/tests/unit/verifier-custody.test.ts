import { axFixtureEnvironment, axFixtureTask } from "../helpers/ax-fixture.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, vi } from "vite-plus/test";
import { Effect, Fiber } from "effect";
import * as Id from "@abracode/contracts/identities";
import { Provider } from "@opencode/schema/provider";
import { Model } from "@opencode/schema/model";
import { Ax } from "../../src/sandbox/ax.ts";
import { actorName } from "../../src/sandbox/task.ts";
import { SandboxAccess } from "../../src/sandbox/access.ts";
import { verifyRemote, reconcileVerifier } from "../../src/sandbox/verifier.ts";
import { CrewError } from "../../src/domain.ts";
import { consumesRetained } from "../../src/workflow/capacity.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { run } from "../effects.ts";

function signal() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function fixture() {
  const model = { providerID: Provider.ID.make("fixture"), id: Model.ID.make("fixture") };
  const f = await retainedExecution({
    current_phase: "verifying",
    object_directory: Id.AbsolutePath.make("/fixture/objects"),
    base_commit: Id.Commit.make("a".repeat(40)),
    target_branch: Id.BranchName.make("main"),
    plan_fingerprint: Id.Fingerprint.make("b".repeat(64)),
    configuration_snapshot: {
      definitions: {},
      digest: "fixture",
      supervisor: model,
      workers: {},
      sandbox: axFixtureEnvironment,
      sandbox_checks: [[Id.Executable.make("check")]],
    },
    operation: {
      id: Id.OperationId.make("verify-one"),
      generation: 0,
      fingerprint: Id.Fingerprint.make("c".repeat(64)),
      action: Id.OperationAction.make("advance"),
      status: "running",
      expected: "Verify candidate",
      started_at: 0,
    },
  });
  const assignment = {
    browser_layout: "external-v1" as const,
    actor_uid: Id.ActorUid.make(randomUUID()),
    role: "apply" as const,
    issue_id: f.execution.issue_id,
    execution_id: f.execution.execution_id,
    generation: 0,
    session_id: Id.SessionId.make("ses_apply"),
    prompt_id: Id.MessageId.make("msg_apply"),
  };
  const candidate = {
    assignment,
    head: f.execution.base_commit!,
    base: f.execution.base_commit!,
    scope: f.execution.plan_fingerprint!,
  };
  const e = await run(
    f.records.commitOwned(f.execution, {
      sandbox_actor: {
        earlier: [],
        candidate,
        current: {
          name: "writer",
          profile_uid: Id.AxProfileUid.make(randomUUID()),
          ax: axFixtureTask().ax,
          assignment,
          environment: f.execution.configuration_snapshot!.sandbox!,
        },
      },
    }),
  );
  return { ...f, e };
}

test("interrupted verification retains confirmed cleanup after operation supersession", async (t) => {
  const f = await fixture();
  const entered = signal();
  const actor = {
    name: "verifier",
    uid: Id.ActorUid.make(randomUUID()),
    profile_uid: Id.AxProfileUid.make(randomUUID()),
    ax: axFixtureTask().ax,
  };
  vi.spyOn(Ax.prototype, "provision").mockImplementation(async (identity) => ({
    ...actor,
    name: actorName(identity),
  }));
  vi.spyOn(Ax.prototype, "resume").mockResolvedValue(undefined);
  const retire = vi.spyOn(Ax.prototype, "retire").mockResolvedValue(undefined);
  vi.spyOn(Ax.prototype, "withClient").mockImplementation(() =>
    Effect.sync(entered.resolve).pipe(Effect.andThen(Effect.never)),
  );
  t.onTestFinished(() => {
    vi.restoreAllMocks();
  });
  const access = new SandboxAccess();
  t.onTestFinished(() => access.close());
  const fiber = Effect.runFork(verifyRemote(f.records, f.e, access));
  await entered.promise;
  const current = (await run(f.records.execution(f.e.issue_id)))!;
  await run(
    f.records.commitControl({
      ...current,
      stop_status: "requested",
      error_or_recovery_reason: "Independent control evidence",
    }),
  );
  await run(Fiber.interrupt(fiber));
  assert.equal(retire.mock.calls.length, 1);
  const stopped = (await run(f.records.execution(f.e.issue_id)))!;
  assert.equal(stopped.control_generation, 1);
  assert.equal(stopped.error_or_recovery_reason, "Independent control evidence");
  assert.equal(stopped.verification_receipt, undefined);
  assert.equal(stopped.sandbox_checks?.retired, true);
});

test("cancellation during creation waits for the receipt and cleans up even if identity persistence fails", async (t) => {
  const f = await fixture(),
    created = signal(),
    release = signal();
  const access = new SandboxAccess();
  t.onTestFinished(() => {
    vi.restoreAllMocks();
    access.close();
  });
  vi.spyOn(Ax.prototype, "provision").mockImplementation(async (identity) => {
    const current = (await run(f.records.execution(f.e.issue_id)))!;
    assert.equal(current.verifier_custody?.state, "provisioning");
    created.resolve();
    await release.promise;
    return {
      name: actorName(identity),
      uid: Id.ActorUid.make(randomUUID()),
      profile_uid: Id.AxProfileUid.make(randomUUID()),
      ax: axFixtureTask().ax,
    };
  });
  const retire = vi.spyOn(Ax.prototype, "retire").mockResolvedValue(undefined);
  const resume = vi.spyOn(Ax.prototype, "resume").mockResolvedValue(undefined);
  const write = f.records.store.set.bind(f.records.store);
  let dropped = false;
  f.records.store.set = (key, value) => {
    if (
      !dropped &&
      key.startsWith("execution/") &&
      typeof value === "object" &&
      value &&
      "verifier_custody" in value &&
      value.verifier_custody &&
      typeof value.verifier_custody === "object" &&
      "actor" in value.verifier_custody
    ) {
      dropped = true;
      return Effect.fail(new CrewError("STORAGE", "Identity write interrupted"));
    }
    return write(key, value);
  };
  const fiber = Effect.runFork(verifyRemote(f.records, f.e, access));
  await created.promise;
  const cancelled = run(Fiber.interrupt(fiber));
  release.resolve();
  await cancelled;
  assert.equal(retire.mock.calls.length, 1);
  assert.equal(resume.mock.calls.length, 0);
  assert.equal((await run(f.records.execution(f.e.issue_id)))!.verifier_custody?.state, "retired");
});

test("uncertain creation is retained across restart without blind reprovisioning or deletion", async (t) => {
  const f = await fixture(),
    access = new SandboxAccess();
  t.onTestFinished(() => {
    vi.restoreAllMocks();
    access.close();
  });
  const provision = vi
    .spyOn(Ax.prototype, "provision")
    .mockRejectedValue(new CrewError("SANDBOX_UNAVAILABLE", "Creation response lost"));
  const retire = vi.spyOn(Ax.prototype, "retire").mockResolvedValue(undefined);
  await assert.rejects(run(verifyRemote(f.records, f.e, access)), /Creation response lost/);
  const unresolved = (await run(f.records.execution(f.e.issue_id)))!;
  assert.equal(unresolved.verifier_custody?.state, "provisioning");
  assert.ok(unresolved.verifier_custody?.name.startsWith("abra-"));
  assert.ok(consumesRetained({ ...unresolved, capacity_observed_idle: true }));
  await assert.rejects(
    run(reconcileVerifier(f.records, unresolved, access)),
    /Provisioning receipt unavailable/,
  );
  await assert.rejects(
    run(verifyRemote(f.records, unresolved, access)),
    /Provisioning receipt unavailable/,
  );
  assert.equal(provision.mock.calls.length, 1);
  assert.equal(retire.mock.calls.length, 0);
});

test("lost cleanup acknowledgement preserves verification failure and reconciles the same actor", async (t) => {
  const f = await fixture(),
    access = new SandboxAccess();
  t.onTestFinished(() => {
    vi.restoreAllMocks();
    access.close();
  });
  vi.spyOn(Ax.prototype, "provision").mockImplementation(async (identity) => ({
    name: actorName(identity),
    uid: Id.ActorUid.make(randomUUID()),
    profile_uid: Id.AxProfileUid.make(randomUUID()),
    ax: axFixtureTask().ax,
  }));
  vi.spyOn(Ax.prototype, "resume").mockRejectedValue(
    new CrewError("SANDBOX_UNAVAILABLE", "Command environment failed"),
  );
  const retire = vi
    .spyOn(Ax.prototype, "retire")
    .mockRejectedValueOnce(new CrewError("SANDBOX_UNAVAILABLE", "Retirement response lost"))
    .mockResolvedValue(undefined);
  await assert.rejects(run(verifyRemote(f.records, f.e, access)), /Command environment failed/);
  const failed = (await run(f.records.execution(f.e.issue_id)))!;
  assert.equal(failed.verifier_custody?.command_error?.message, "Command environment failed");
  assert.match(failed.verifier_custody?.error ?? "", /Retirement response lost/);
  const recovered = await run(reconcileVerifier(f.records, failed, access));
  assert.deepEqual(retire.mock.calls[1], retire.mock.calls[0]);
  assert.equal(recovered.verifier_custody?.state, "retired");
  assert.equal(recovered.verifier_custody?.error, undefined);
  assert.equal(recovered.verifier_custody?.command_error?.message, "Command environment failed");
  assert.equal(recovered.verification_receipt, undefined);
});

test("a conflicting creation receipt is never activated or deleted", async (t) => {
  const f = await fixture(),
    access = new SandboxAccess();
  t.onTestFinished(() => {
    vi.restoreAllMocks();
    access.close();
  });
  vi.spyOn(Ax.prototype, "provision").mockResolvedValue({
    name: "foreign-actor",
    uid: Id.ActorUid.make(randomUUID()),
    profile_uid: Id.AxProfileUid.make(randomUUID()),
    ax: axFixtureTask().ax,
  });
  const resume = vi.spyOn(Ax.prototype, "resume").mockResolvedValue(undefined);
  const retire = vi.spyOn(Ax.prototype, "retire").mockResolvedValue(undefined);
  await assert.rejects(
    run(verifyRemote(f.records, f.e, access)),
    /differs from its retained creation intent/,
  );
  const unresolved = (await run(f.records.execution(f.e.issue_id)))!;
  assert.equal(unresolved.verifier_custody?.actor, undefined);
  assert.equal(unresolved.verifier_custody?.state, "provisioning");
  assert.equal(resume.mock.calls.length, 0);
  assert.equal(retire.mock.calls.length, 0);
});

test("a command returning after control changes cannot publish old results but can retire its exact resource", async (t) => {
  const f = await fixture(),
    access = new SandboxAccess(),
    entered = signal(),
    release = signal();
  t.onTestFinished(() => {
    vi.restoreAllMocks();
    access.close();
  });
  const transfer = await import("@abracode/agents/git-transfer");
  vi.spyOn(transfer, "sourceBundle").mockResolvedValue("fixture-bundle");
  vi.spyOn(Ax.prototype, "provision").mockImplementation(async (identity) => ({
    name: actorName(identity),
    uid: Id.ActorUid.make(randomUUID()),
    profile_uid: Id.AxProfileUid.make(randomUUID()),
    ax: axFixtureTask().ax,
  }));
  vi.spyOn(Ax.prototype, "resume").mockResolvedValue(undefined);
  const retire = vi.spyOn(Ax.prototype, "retire").mockResolvedValue(undefined);
  const client = {
    rpc: () => ({
      bind: () => Effect.succeed({}),
      source: () => Effect.succeed({}),
      check: () =>
        Effect.promise(async () => {
          entered.resolve();
          await release.promise;
          return {
            state: "complete",
            result: {
              exit: 0,
              output: "Passed",
              mutated: false,
              overflow: false,
              timed_out: false,
            },
          };
        }),
    }),
  };
  vi.spyOn(Ax.prototype, "withClient").mockImplementation((_actor, use) => use(client as never));
  const pending = run(verifyRemote(f.records, f.e, access));
  await entered.promise;
  const current = (await run(f.records.execution(f.e.issue_id)))!;
  await run(
    f.records.commitControl({
      ...current,
      stop_status: "requested",
      error_or_recovery_reason: "Independent current evidence",
    }),
  );
  release.resolve();
  await assert.rejects(pending, /superseded|ownership/i);
  const stopped = (await run(f.records.execution(f.e.issue_id)))!;
  assert.deepEqual(stopped.sandbox_checks?.results, []);
  assert.equal(stopped.verification_receipt, undefined);
  assert.equal(stopped.verifier_custody?.state, "retired");
  assert.equal(stopped.error_or_recovery_reason, "Independent current evidence");
  assert.equal(retire.mock.calls.length, 1);
});

test("restart blocks replacement on conflicting earlier custody without replaying an uncertain command", async (t) => {
  const f = await fixture(),
    access = new SandboxAccess();
  t.onTestFinished(() => {
    vi.restoreAllMocks();
    access.close();
  });
  const actor = {
    name: "original-verifier",
    uid: Id.ActorUid.make(randomUUID()),
    profile_uid: Id.AxProfileUid.make(randomUUID()),
    ax: axFixtureTask().ax,
  };
  let pending = await run(
    f.records.commitOwned(f.e, {
      verifier_custody: {
        operation_id: f.e.operation!.id,
        generation: 0,
        head: f.e.base_commit!,
        name: actor.name,
        state: "active",
        actor,
        command_error: { code: "SANDBOX_VERIFIER", message: "Command outcome unconfirmed" },
      },
    }),
  );
  pending = await run(
    f.records.beginOperation(pending, {
      ...pending.operation!,
      id: Id.OperationId.make("new-operation"),
      status: "prepared",
    }),
  );
  const { Records } = await import("../../src/storage/store.ts");
  const reopened = new Records(f.records.store, f.records.coordination);
  const retire = vi
    .spyOn(Ax.prototype, "retire")
    .mockRejectedValue(new CrewError("SANDBOX_IDENTITY", "Actor name belongs to a different UID"));
  const provision = vi.spyOn(Ax.prototype, "provision");
  const command = vi.spyOn(Ax.prototype, "withClient");
  await assert.rejects(run(verifyRemote(reopened, pending, access)), /different UID/);
  assert.deepEqual(retire.mock.calls[0]?.[0], actor);
  assert.ok(retire.mock.calls[0]?.[1]?.signal instanceof AbortSignal);
  assert.equal(provision.mock.calls.length, 0);
  assert.equal(command.mock.calls.length, 0);
  const retained = (await run(reopened.execution(pending.issue_id)))!;
  assert.deepEqual(retained.verifier_custody?.actor, actor);
  assert.equal(retained.verifier_custody?.operation_id, f.e.operation!.id);
  assert.equal(retained.operation?.id, "new-operation");
  assert.equal(retained.verifier_custody?.command_error?.message, "Command outcome unconfirmed");
});

test("uncertain command replies retain exact custody through failed cleanup, restart and writer pause", async (t) => {
  const f = await fixture(),
    access = new SandboxAccess();
  t.onTestFinished(() => {
    vi.restoreAllMocks();
    access.close();
  });
  const transfer = await import("@abracode/agents/git-transfer");
  vi.spyOn(transfer, "sourceBundle").mockResolvedValue("fixture-bundle");
  const provision = vi.spyOn(Ax.prototype, "provision").mockImplementation(async (identity) => ({
    name: actorName(identity),
    uid: Id.ActorUid.make(randomUUID()),
    profile_uid: Id.AxProfileUid.make(randomUUID()),
    ax: axFixtureTask().ax,
  }));
  vi.spyOn(Ax.prototype, "resume").mockResolvedValue(undefined);
  const retire = vi
    .spyOn(Ax.prototype, "retire")
    .mockRejectedValue(new CrewError("SANDBOX_UNAVAILABLE", "Cleanup unconfirmed"));
  const commands: number[] = [];
  const client = {
    rpc: () => ({
      bind: () => Effect.succeed({}),
      source: () => Effect.succeed({}),
      check: (input: { index: number }) =>
        Effect.sync(() => {
          commands.push(input.index);
          return { state: "uncertain", result: null };
        }),
    }),
  };
  vi.spyOn(Ax.prototype, "withClient").mockImplementation((_actor, use) => use(client as never));
  await assert.rejects(run(verifyRemote(f.records, f.e, access)), /no confirmed result/);
  const uncertain = (await run(f.records.execution(f.e.issue_id)))!;
  assert.deepEqual(commands, [0]);
  assert.deepEqual(uncertain.sandbox_checks?.results, []);
  assert.equal(uncertain.verification_receipt, undefined);
  assert.equal(uncertain.verifier_custody?.state, "active");
  assert.match(uncertain.verifier_custody?.command_error?.message ?? "", /no confirmed result/);
  const { Records } = await import("../../src/storage/store.ts");
  const reopened = new Records(f.records.store, f.records.coordination);
  await assert.rejects(run(verifyRemote(reopened, uncertain, access)), /Cleanup unconfirmed/);
  assert.equal(provision.mock.calls.length, 1);
  assert.deepEqual(commands, [0]);
  const latest = (await run(reopened.execution(f.e.issue_id)))!;
  const paused = await run(
    reopened.commitControl({
      ...latest,
      current_phase: "interrupted",
      resume_phase: "verifying",
      stop_status: "confirmed",
      paused_session_id: latest.sandbox_actor!.current.assignment.session_id,
    }),
  );
  retire.mockResolvedValue(undefined);
  const recovered = await run(reconcileVerifier(reopened, paused, access));
  assert.deepEqual(retire.mock.calls.at(-1), retire.mock.calls[0]);
  assert.equal(recovered.verifier_custody?.state, "retired");
  assert.equal(recovered.paused_session_id, paused.paused_session_id);
  assert.equal(recovered.prompt_id, paused.prompt_id);
  assert.equal(recovered.stop_status, "confirmed");
  assert.equal(recovered.current_phase, "interrupted");
  assert.equal(recovered.verification_receipt, undefined);
});
