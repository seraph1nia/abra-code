import { tryDomainValue } from "../effect.ts";
import { Ax } from "./ax.ts";
import type { SandboxAccess } from "./access.ts";
import { actorCommand, assertCommandPassed, repositorySetup } from "./commands.ts";
import { Cause, Effect, Exit, Option, Schedule } from "effect";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { OperationId } from "@abracode/contracts/identities";
import { sourceBundle } from "@abracode/agents/git-transfer";
import { CrewError, ensure, type Execution, type ExecutionDraft } from "../domain.ts";
import { actorLocation } from "./workspace.ts";
import { sandboxIO, actorName } from "./task.ts";
import { verificationCommand } from "../config/contracts.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import type { Records } from "../storage/store.ts";

type Custody = NonNullable<Execution["verifier_custody"]>;
type Actor = NonNullable<Custody["actor"]>;

/** Resource cleanup authority is exact identity, independently of command-result authority. */
class VerifierCustody {
  constructor(
    private records: Records,
    private e: Execution,
    private tasks: Ax,
  ) {}
  update(expected: Custody, change: (current: Custody, e: Execution) => Partial<ExecutionDraft>) {
    return this.records.update(this.e.issue_id, (current) => {
      const retained = current.verifier_custody;
      ensure(
        current.execution_id === this.e.execution_id &&
          retained &&
          retained.operation_id === expected.operation_id &&
          retained.generation === expected.generation &&
          retained.head === expected.head &&
          retained.name === expected.name &&
          (!expected.actor ||
            !retained.actor ||
            (retained.actor.uid === expected.actor.uid &&
              retained.actor.profile_uid === expected.actor.profile_uid &&
              retained.actor.template_uid === expected.actor.template_uid &&
              canonicalJSON(retained.actor.ax) === canonicalJSON(expected.actor.ax))),
        "SANDBOX_IDENTITY",
        "Verifier custody changed; preserve the original resource",
      );
      return { ...current, ...change(retained, current) };
    });
  }
  cleanup(custody: Custody, actor = custody.actor) {
    return Effect.gen({ self: this }, function* () {
      if (custody.state === "retired") return;
      if (!actor && custody.state !== "prepared")
        return yield* new CrewError(
          "VERIFIER_PROVISIONING_UNCERTAIN",
          "Provisioning receipt unavailable for " +
            custody.name +
            ". Preserve this actor/template and inspect the original creation outcome; automatic activation or reprovisioning is refused.",
        );
      // Validate retained custody before any native deletion, including recovery.
      yield* this.update({ ...custody, actor }, () => ({}));
      if (actor) yield* sandboxIO(() => this.tasks.retire(actor));
      yield* this.update({ ...custody, actor }, (retained, current) => ({
        verifier_custody: { ...retained, actor, state: "retired", error: undefined },
        ...(actor &&
          current.sandbox_checks?.actor_uid === actor.uid && {
            sandbox_checks: { ...current.sandbox_checks, retired: true },
          }),
      }));
    }).pipe(
      Effect.tapError((error) =>
        this.update({ ...custody, actor }, (retained) => ({
          verifier_custody: {
            ...retained,
            ...(actor && { actor }),
            error: error.message.slice(0, 2048),
          },
        })).pipe(Effect.ignore),
      ),
    );
  }
}

/** Recover only exact verifier resources, never prompts or uncertain commands. */
export const reconcileVerifier = Effect.fn("Sandbox.reconcileVerifier")(function* (
  records: Records,
  input: Execution,
  access: SandboxAccess,
) {
  let e = (yield* records.execution(input.issue_id))!;
  if (!e || e.execution_id !== input.execution_id)
    return yield* new CrewError("SANDBOX_IDENTITY", "Verifier execution identity changed");
  const env = e.configuration_snapshot?.sandbox;
  if (!env) return e;
  // Existing result receipts already contain the exact resource identity. Give
  // unresolved older receipts the same cleanup protocol without rewriting results.
  const previous = e.sandbox_checks;
  if (!e.verifier_custody && previous && !previous.retired) {
    if (!previous.actor)
      return yield* new CrewError(
        "VERIFIER_CLEANUP_UNCONFIRMED",
        "Retained verifier lacks its actor receipt; inspect and preserve the original resource",
      );
    const legacy = previous.actor;
    e = yield* records.update(e.issue_id, (current) => {
      ensure(
        current.execution_id === e.execution_id &&
          current.sandbox_checks?.actor_uid === previous.actor_uid,
        "SANDBOX_IDENTITY",
        "Earlier verifier evidence changed",
      );
      if (current.verifier_custody) return;
      return {
        ...current,
        verifier_custody: {
          operation_id: previous.operation_id ?? OperationId.make("legacy-" + legacy.uid),
          generation: current.control_generation,
          head: previous.head,
          name: legacy.name,
          state: "active",
          actor: legacy,
        },
      };
    });
  }
  if (!e.verifier_custody || e.verifier_custody.state === "retired") return e;
  const tasks = yield* tryDomainValue(() => new Ax(env, access));
  yield* new VerifierCustody(records, e, tasks).cleanup(e.verifier_custody);
  return (yield* records.execution(e.issue_id))!;
});

/** One isolated verifier owns the captured command sequence and its complete resource lifetime. */
export const verifyRemote = Effect.fn("Sandbox.verifyRemote")(function* (
  records: Records,
  input: Execution,
  access: SandboxAccess,
) {
  let e = yield* reconcileVerifier(records, input, access);
  e = yield* records.ownedSnapshot(input);
  const env = e.configuration_snapshot?.sandbox,
    commands = e.configuration_snapshot?.sandbox_checks;
  const candidate = e.sandbox_actor?.candidate,
    objects = e.object_directory;
  if (!env || !commands?.length || !candidate || !objects || !e.operation)
    return yield* new CrewError(
      "SANDBOX_VERIFIER",
      "An adopted candidate and captured checks are required",
    );
  const operation = e.operation.id;
  const retained = e.sandbox_checks?.operation_id === operation ? e.sandbox_checks : undefined;
  if (retained) {
    if (retained.head !== candidate.head)
      return yield* new CrewError(
        "SANDBOX_IDENTITY",
        "The retained check belongs to another candidate",
      );
    for (const result of retained.results) yield* assertCommandPassed(result);
    if (retained.retired && retained.results.length === commands.length) return e;
    return yield* new CrewError(
      "SANDBOX_VERIFIER",
      "Earlier verification is incomplete; inspect its command evidence before explicitly retrying a new operation",
    );
  }
  const identity = { kind: "verifier", candidate, operation } as const;
  let custody: Custody = {
    operation_id: operation,
    generation: e.control_generation,
    head: candidate.head,
    name: actorName(identity),
    state: "prepared",
  };
  e = yield* records.commitOwned(e, { verifier_custody: custody });
  const tasks = yield* tryDomainValue(() => new Ax(env, access));
  const lease = new VerifierCustody(records, e, tasks);
  let actor: Actor | undefined;
  let cleanupError: CrewError | undefined;
  const results: NonNullable<Execution["sandbox_checks"]>["results"][number][] = [];
  const checks = () => ({
    head: candidate.head,
    actor_uid: actor!.uid,
    actor: actor!,
    operation_id: operation,
    results: [...results],
  });
  const body = Effect.uninterruptibleMask((restore) =>
    Effect.gen(function* () {
      const provisioning: Custody = { ...custody, state: "provisioning" };
      e = yield* records.commitOwned(e, { verifier_custody: provisioning });
      custody = provisioning;
      // Acquire and retain the native receipt before honoring cancellation. If
      // acquisition fails after external creation, the durable intent stays uncertain.
      const offered = yield* sandboxIO(() => tasks.provision(identity, {}, true));
      if (offered.name !== custody.name)
        return yield* new CrewError(
          "SANDBOX_IDENTITY",
          "Provisioned verifier differs from its retained creation intent",
        );
      actor = offered;
      custody = { ...custody, state: "active", actor };
      e = yield* records.commitOwned(e, { verifier_custody: custody, sandbox_checks: checks() });
      const assignedActor = actor;
      const assignment = { ...candidate.assignment, actor_uid: actor.uid };
      const options = { location: actorLocation };
      return yield* restore(
        Effect.gen(function* () {
          yield* sandboxIO(() => tasks.resume(assignedActor));
          yield* tasks
            .withClient(assignedActor, (c) =>
              nativeDomain(c.rpc(workerChannel)).bind(assignment, options),
            )
            .pipe(Effect.retry({ times: 20, schedule: Schedule.spaced("500 millis") }));
          const data = yield* sandboxIO(() => sourceBundle(objects, candidate.head));
          yield* tasks.withClient(assignedActor, (c) =>
            nativeDomain(c.rpc(workerChannel)).source(
              { assignment, base: candidate.head, data },
              options,
            ),
          );
          const setup = env.setup ?? [];
          if (setup.length)
            yield* tasks.withClient(assignedActor, (c) =>
              repositorySetup(c, assignment, candidate.head, setup),
            );
          for (const [index, command] of commands.entries()) {
            const result = yield* tasks.withClient(assignedActor, (c) =>
              actorCommand(c, assignment, candidate.head, setup.length + index, command),
            );
            results.push({
              ...result,
              command: verificationCommand(command).argv.join(" "),
              index,
            });
            e = yield* records.commitOwned(e, { sandbox_checks: checks() });
            yield* assertCommandPassed(result);
          }
          return e;
        }),
      );
    }),
  ).pipe(
    Effect.onExit((exit) =>
      Effect.gen(function* () {
        if (Exit.isFailure(exit)) {
          const failure = Cause.findErrorOption(exit.cause);
          if (Option.isSome(failure))
            yield* lease
              .update({ ...custody, actor }, (current) => ({
                verifier_custody: {
                  ...current,
                  command_error: {
                    code: failure.value.code,
                    message: failure.value.message.slice(0, 2048),
                  },
                },
              }))
              .pipe(Effect.ignore);
        }
        yield* lease.cleanup(custody, actor).pipe(
          Effect.catch((error) =>
            Effect.sync(() => {
              cleanupError = error;
            }).pipe(Effect.andThen(Effect.logWarning("Verifier cleanup unconfirmed", error.code))),
          ),
        );
      }),
    ),
  );
  yield* body;
  if (cleanupError) return yield* cleanupError;
  return yield* records.ownedSnapshot(e);
});
