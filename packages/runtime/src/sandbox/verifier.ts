import type { SandboxAccess } from "./access.ts";
import { actorCommand, assertCommandPassed, repositorySetup } from "./commands.ts";
import { Effect, Schedule } from "effect";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { sourceBundle } from "@abracode/agents/git-transfer";
import { CrewError, type Execution } from "../domain.ts";
import { actorLocation } from "./workspace.ts";
import { Substrate, sandboxIO } from "./substrate.ts";
import { verificationCommand } from "../config/contracts.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import type { Records } from "../storage/store.ts";
/** One isolated verifier owns the whole captured command sequence and no provider credentials. */
export const verifyRemote = Effect.fn("Sandbox.verifyRemote")(function* (
  records: Records,
  e: Execution,
  access: SandboxAccess,
) {
  const env = e.configuration_snapshot?.sandbox,
    commands = e.configuration_snapshot?.sandbox_checks;
  const candidate = e.sandbox_actor?.candidate;
  const objects = e.object_directory;
  if (!env || !commands?.length || !candidate || !objects || !e.operation)
    return yield* new CrewError(
      "SANDBOX_VERIFIER",
      "An adopted candidate and captured checks are required",
    );
  const substrate = new Substrate(env, access);
  const operation = e.operation.id;
  const retained = e.sandbox_checks?.operation_id === operation ? e.sandbox_checks : undefined;
  if (retained && retained.head !== candidate.head)
    return yield* new CrewError(
      "SANDBOX_IDENTITY",
      "The retained check belongs to another candidate",
    );
  const actor =
    retained?.actor ??
    (yield* sandboxIO(() =>
      substrate.provision({ kind: "verifier", candidate, operation }, {}, true),
    ));
  const results = [...(retained?.results ?? [])];
  const snapshot = () => ({
    head: candidate.head,
    actor_uid: actor.uid,
    actor,
    operation_id: operation,
    results: [...results],
  });
  if (!retained) e = yield* records.commitOwned(e, { sandbox_checks: snapshot() });
  const assignment = { ...candidate.assignment, actor_uid: actor.uid };
  const options = { location: actorLocation };
  const run = Effect.gen(function* () {
    for (const previous of results) yield* assertCommandPassed(previous);
    if (results.length === commands.length) return e;
    yield* sandboxIO(() => substrate.resume(actor));
    yield* substrate
      .withClient(actor, (c) => nativeDomain(c.rpc(workerChannel)).bind(assignment, options))
      .pipe(Effect.retry({ times: 20, schedule: Schedule.spaced("500 millis") }));
    const data = yield* sandboxIO(() => sourceBundle(objects, candidate.head));
    yield* substrate.withClient(actor, (c) =>
      nativeDomain(c.rpc(workerChannel)).source(
        { assignment, base: candidate.head, data },
        options,
      ),
    );

    const setup = env.setup ?? [];
    if (setup.length)
      yield* substrate.withClient(actor, (c) =>
        repositorySetup(c, assignment, candidate.head, setup),
      );
    for (const [index, command] of commands.entries()) {
      if (index < results.length) continue;
      const result = yield* substrate.withClient(actor, (c) =>
        actorCommand(c, assignment, candidate.head, setup.length + index, command),
      );
      results.push({ ...result, command: verificationCommand(command).argv.join(" "), index });
      e = yield* records.commitOwned(e, { sandbox_checks: snapshot() });
      yield* assertCommandPassed(result);
    }
    return e;
  });
  const result = yield* Effect.result(run);
  if (!retained?.retired) {
    yield* sandboxIO(() => substrate.retire(actor));
    e = yield* records.commitOwned(e, { sandbox_checks: { ...snapshot(), retired: true } });
  }
  return result._tag === "Success" ? e : yield* result.failure;
});
