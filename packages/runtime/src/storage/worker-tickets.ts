import { Effect } from "effect";
import type { IssueId, SessionId } from "@abracode/contracts/identities";
import type { Execution } from "../domain.ts";
import { CrewError } from "../errors.ts";
import { hasWorkerSession, workerSessionIDs } from "../workflow/worker-assignment.ts";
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

/** A bounded lookup hint. Every hit reads current records; collisions never select the last writer. */
export class WorkerTickets {
  private tickets = new Map<SessionId, Set<IssueId>>();
  remember(execution: Execution) {
    for (const [session, owners] of this.tickets) {
      owners.delete(execution.issue_id);
      if (!owners.size) this.tickets.delete(session);
    }
    for (const session of workerSessionIDs(execution)) {
      if (!session) continue;
      const owners = this.tickets.get(session) ?? new Set<IssueId>();
      owners.add(execution.issue_id);
      this.tickets.delete(session);
      this.tickets.set(session, owners);
      if (this.tickets.size > maxWorkerTickets)
        this.tickets.delete(this.tickets.keys().next().value!);
    }
  }

  lookup = Effect.fn("Records.workerAssignment")(
    { self: this },
    function* (records: Records, session: SessionId) {
      const scan = () =>
        Effect.gen({ self: this }, function* () {
          const { values, diagnostics } = yield* records.executionScan;
          for (const diagnostic of diagnostics) {
            const raw = yield* records.store.get(diagnostic.key);
            if (claimsSession(raw, session))
              return yield* new CrewError(
                "SANDBOX_IDENTITY",
                "Worker session belongs to an unreadable retained record; preserve it and use a compatible runtime",
              );
          }
          for (const e of values) this.remember(e);
          return values.filter((e) => hasWorkerSession(e, session));
        });
      let matches: Execution[];
      const tickets = this.tickets.get(session);
      if (!tickets) matches = yield* scan();
      else {
        matches = [];
        for (const issue of tickets) {
          const current = yield* records.execution(issue).pipe(Effect.result);
          if (current._tag === "Failure") return yield* current.failure;
          if (current.success && hasWorkerSession(current.success, session))
            matches.push(current.success);
        }
        if (!matches.length) {
          this.tickets.delete(session);
          matches = yield* scan();
        }
      }
      if (matches.length > 1)
        return yield* new CrewError(
          "SANDBOX_IDENTITY",
          "Worker session is retained by multiple executions",
        );
      return matches[0];
    },
  );
}
