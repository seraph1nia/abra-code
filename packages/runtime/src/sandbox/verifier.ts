import { Clock, Effect, Schema, Schedule } from "effect";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { sourceBundle } from "@abracode/agents/sandbox-git";
import { CrewError, type Execution } from "../domain.ts";
import { actorLocation } from "./workers.ts";
import { Substrate, sandboxIO } from "./substrate.ts";
import { verificationCommand } from "../config/contracts.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import { decode } from "../decode.ts";
import type { Records } from "../storage/store.ts";
const Result = Schema.Struct({
  exit: Schema.Int,
  output: Schema.String.check(Schema.isMaxLength(8192)),
  timed_out: Schema.Boolean,
  overflow: Schema.Boolean,
  mutated: Schema.Boolean,
});
/** One isolated verifier owns the whole captured command sequence and no provider credentials. */
export const verifyRemote = Effect.fn("Sandbox.verifyRemote")(function* (
  records: Records,
  e: Execution,
) {
  const env = e.configuration_snapshot?.sandbox,
    commands = e.configuration_snapshot?.sandbox_checks;
  const candidate = e.sandbox_actor?.candidate;
  if (!env || !commands?.length || !candidate || !e.worktree_directory || !e.operation)
    return yield* new CrewError(
      "SANDBOX_VERIFIER",
      "An adopted candidate and captured checks are required",
    );
  const substrate = new Substrate(env);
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
  const assertPassed = (r: (typeof results)[number]) =>
    r.mutated
      ? Effect.fail(new CrewError("CHECKS_MUTATED", "The verifier changed the adopted candidate"))
      : r.exit !== 0 || r.overflow || r.timed_out
        ? Effect.fail(
            new CrewError("VERIFICATION_FAILED", "Sandbox check failed: " + r.output.slice(-2048)),
          )
        : Effect.void;
  const assignment = { ...candidate.assignment, actor_uid: actor.uid };
  const options = { location: actorLocation };
  const run = Effect.gen(function* () {
    for (const previous of results) yield* assertPassed(previous);
    if (results.length === commands.length) return e;
    yield* substrate
      .withClient(actor, (c) => nativeDomain(c.rpc(workerChannel)).bind(assignment, options))
      .pipe(Effect.retry({ times: 20, schedule: Schedule.spaced("500 millis") }));
    const data = yield* sandboxIO(() => sourceBundle(e.worktree_directory!, candidate.head));
    yield* substrate.withClient(actor, (c) =>
      nativeDomain(c.rpc(workerChannel)).source(
        { assignment, base: candidate.head, data },
        options,
      ),
    );

    for (const [index, command] of commands.entries()) {
      if (index < results.length) continue;
      const input = { ...verificationCommand(command), head: candidate.head, assignment, index };
      const deadline = (yield* Clock.currentTimeMillis) + input.deadline_ms + 30_000;
      for (;;) {
        if ((yield* Clock.currentTimeMillis) > deadline)
          return yield* new CrewError(
            "SANDBOX_VERIFIER",
            "Verifier did not confirm a result before its deadline",
          );
        const raw = yield* substrate.withClient(actor, (c) =>
          nativeDomain(c.rpc(workerChannel)).check(input, options),
        );
        const reply = yield* decode(
          Schema.Struct({
            state: Schema.Literals(["running", "complete", "uncertain"]),
            result: Schema.NullOr(Result),
          }),
          raw,
          "Sandbox verifier response",
        );
        if (reply.state === "uncertain")
          return yield* new CrewError(
            "SANDBOX_VERIFIER",
            "Verifier restarted with an unresolved command",
          );
        if (reply.result) {
          results.push({ ...reply.result, command: input.argv.join(" "), index });
          e = yield* records.commitOwned(e, { sandbox_checks: snapshot() });
          yield* assertPassed(results[index]);
          break;
        }
        yield* Effect.sleep("250 millis");
      }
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
