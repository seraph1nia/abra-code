import { Effect, Option } from "effect";
import type { IssueId, SessionId } from "@abracode/contracts/identities";
import type { Execution } from "../domain.ts";
import { CrewError } from "../errors.ts";
import { hasWorkerSession } from "../workflow/worker-assignment.ts";
import type { Records } from "./store.ts";

/** Claims from unreadable records are used only to refuse mutation, never to grant ownership. */
function claimsSession(raw: unknown, session: SessionId) {
  const read = (value: unknown, field: string): unknown =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? Reflect.get(value, field)
      : undefined;
  const array = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
  const actor = read(raw, "sandbox_actor");
  const routes = [read(actor, "current"), ...array(read(actor, "earlier"))];
  const histories = [
    ...array(read(raw, "rounds")),
    ...array(read(read(raw, "finishing"), "synchronization")),
  ];
  return (
    ["explore", "apply", "review", "research"].some(
      (role) => read(raw, role + "_session_id") === session,
    ) ||
    read(read(raw, "session_intent"), "id") === session ||
    routes.some((r) => read(read(r, "assignment"), "session_id") === session) ||
    histories.some((h) => array(read(h, "worker_sessions")).some((w) => read(w, "id") === session))
  );
}

const maxWorkerTickets = 2048;

/** Bounded owner hints from a coherent inventory revision, including negative lookups.
 * Local hints cannot establish uniqueness: another controller may add a claim. */
export class WorkerTickets {
  private readonly tickets = new Map<
    SessionId,
    {
      revision: string | undefined;
      issue: IssueId | undefined;
    }
  >();

  lookup = Effect.fn("Records.workerAssignment")(
    { self: this },
    function* (records: Records, session: SessionId) {
      for (let attempt = 0; attempt < 16; attempt++) {
        const snapshot = yield* records.coordination.with(
          () =>
            Effect.gen({ self: this }, function* () {
              const revision = yield* records.observationRevision;
              const cached = this.tickets.get(session);
              if (cached && cached.revision === revision) {
                const execution = cached.issue ? yield* records.execution(cached.issue) : undefined;
                return { kind: "cached" as const, execution };
              }
              return { kind: "scan" as const, revision };
            }),
          { shared: true },
        );
        if (snapshot.kind === "cached") return snapshot.execution;

        // Scan outside coordination, then reject a mixed capture before caching it.
        const { values, diagnostics } = yield* records.executionScan;
        let unreadable = false;
        for (const diagnostic of diagnostics) {
          if (claimsSession(yield* records.store.get(diagnostic.key), session)) unreadable = true;
        }
        const matches = values.filter((e) => hasWorkerSession(e, session));
        const result = yield* records.coordination.with(
          () =>
            Effect.gen({ self: this }, function* () {
              if ((yield* records.observationRevision) !== snapshot.revision)
                return Option.none<Execution | undefined>();
              if (unreadable)
                return yield* new CrewError(
                  "SANDBOX_IDENTITY",
                  "Worker session belongs to an unreadable retained record; preserve it and use a compatible runtime",
                );
              if (matches.length > 1)
                return yield* new CrewError(
                  "SANDBOX_IDENTITY",
                  "Worker session is retained by multiple executions",
                );
              const execution = matches[0];
              this.tickets.delete(session);
              this.tickets.set(session, {
                revision: snapshot.revision,
                issue: execution?.issue_id,
              });
              if (this.tickets.size > maxWorkerTickets)
                this.tickets.delete(this.tickets.keys().next().value!);
              return Option.some(execution);
            }),
          { shared: true },
        );
        if (Option.isSome(result)) return result.value;
      }
      return yield* new CrewError(
        "LOCKED",
        "Worker assignment inventory is changing; retry lookup",
      );
    },
  );
}
