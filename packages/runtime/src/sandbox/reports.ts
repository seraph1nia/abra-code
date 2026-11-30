import { Effect, Queue, Stream } from "effect";
import type { OpenCodeClient } from "@opencode/client/effect";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { type WorkerReport } from "@abracode/contracts/workflow/worker-report";
import { type SessionId } from "@abracode/contracts/identities";

import { actorLocation } from "./workspace.ts";

import { workerSessionID } from "../workflow/worker-assignment.ts";

import { type Execution } from "../domain.ts";
import type { Records } from "../storage/store.ts";

import { nativeDomain } from "../opencode/native-call.ts";

import { collectWorkerReport, type ReportActor } from "./report-channel.ts";
import type { WorkerReportPort } from "../workflow/worker-report-ports.ts";
import type { CrewError } from "../domain.ts";
import { canonicalJSON } from "../presentation/identity.ts";

import type { SandboxHistory } from "./history.ts";
import { AssignmentConnections } from "./connections.ts";
const rpc = (c: OpenCodeClient) => nativeDomain(c.rpc(workerChannel));
/** Owns report refresh scheduling and the typed actor report transport. */
export class SandboxReports {
  private queue?: Queue.Queue<SessionId>;
  private readonly refreshes = new Map<SessionId, "queued" | "reading" | "dirty">();
  private readonly nativeRefresh = new Set<SessionId>();
  constructor(
    readonly records: Records,
    readonly connections: AssignmentConnections,
    readonly history: SandboxHistory,
  ) {}
  private refresh(id: SessionId) {
    if (this.refreshes.get(id) === "reading") this.refreshes.set(id, "dirty");
    if (this.queue && !this.refreshes.has(id)) {
      this.refreshes.set(id, "queued");
      Queue.offerUnsafe(this.queue, id);
    }
  }
  monitor = Effect.fn("Sandbox.monitor")(
    { self: this },
    function* (
      c: WorkerReportPort & {
        attention: { observe(session: SessionId): Effect.Effect<unknown, CrewError> };
      },
    ) {
      const queue = yield* Queue.unbounded<SessionId>();
      this.queue = queue;
      this.connections.onEvent = (id, native) => {
        if (native) this.nativeRefresh.add(id);
        this.refresh(id);
      };
      yield* Effect.addFinalizer(() =>
        Effect.gen({ self: this }, function* () {
          this.queue = undefined;
          yield* this.connections.close;
          this.refreshes.clear();
          this.nativeRefresh.clear();
          yield* Queue.shutdown(queue);
        }),
      );
      for (const e of yield* this.records.executions) {
        const route = e.sandbox_actor?.current;
        if (route && !route.stopped && !e.stop_status && e.current_phase !== "completed") {
          yield* this.connections.observe(route);
        }
      }
      yield* Stream.fromQueue(queue).pipe(
        Stream.mapEffect(
          (id) =>
            Effect.gen({ self: this }, function* () {
              this.refreshes.set(id, "reading");
              const e = yield* this.records.workerAssignment(id);
              const native = this.nativeRefresh.delete(id);
              if (
                e?.sandbox_actor?.current.assignment.session_id === id &&
                !e.sandbox_actor.current.stopped &&
                e.active_role &&
                !e.stop_status
              ) {
                const route = e.sandbox_actor.current;
                yield* this.connections
                  .withClient(route, (client) => this.history.capture(route, client))
                  .pipe(
                    Effect.timeout("5 seconds"),
                    Effect.catch((error) => Effect.logDebug("Worker archive pending", error._tag)),
                  );
                yield* this.collect(c, e);
                if (native) yield* c.attention.observe(id);
              }
            }).pipe(
              Effect.catch((error) => Effect.logDebug("Sandbox report pending", error.code)),
              Effect.ensuring(
                Effect.sync(() => {
                  const dirty = this.refreshes.get(id) === "dirty";
                  this.refreshes.delete(id);
                  if (dirty && !this.connections.stopping(id)) this.refresh(id);
                }),
              ),
            ),
          { concurrency: 4 },
        ),
        Stream.runDrain,
        Effect.forkScoped,
      );
      yield* Effect.sync(() => {
        for (const id of this.connections.observing) this.refresh(id);
      }).pipe(Effect.delay("15 seconds"), Effect.forever, Effect.forkScoped);
    },
  );
  collect = Effect.fn("Sandbox.collect")(
    { self: this },
    function* (controller: WorkerReportPort, e: Execution) {
      const session = workerSessionID(e);
      if (
        !session ||
        !e.prompt_id ||
        !e.sandbox_actor ||
        !e.configuration_snapshot?.sandbox ||
        e.stop_status
      )
        return;
      const route = yield* this.connections.route(session);
      if (!route || route.stopped) return;
      const assignment = route.assignment;

      const options = { location: actorLocation };
      const actor: ReportActor = {
        poll: (a) =>
          this.connections
            .withClient(route, (c) => rpc(c).poll(a, options))
            .pipe(Effect.map((v) => v.report)),
        origin: (r) =>
          this.connections
            .withClient(route, (c) =>
              nativeDomain(c.session).context({ sessionID: assignment.session_id }),
            )
            .pipe(
              Effect.map((messages) => {
                const index = messages.findIndex(
                  (m) => m.id === r.message_id && m.type === "assistant",
                );
                if (index < 0) return;
                const message = messages[index];
                if (
                  message.type !== "assistant" ||
                  !message.content.some(
                    (p) =>
                      p.type === "tool" &&
                      p.id === r.call_id &&
                      p.name === "abra_" + r.tool &&
                      "input" in p.state &&
                      canonicalJSON(p.state.input) === canonicalJSON(r.input),
                  )
                )
                  return;
                return messages.slice(0, index).findLast((m) => m.type === "user")?.id;
              }),
            ),
        capture: (r: WorkerReport) =>
          this.connections
            .withClient(route, (c) => rpc(c).capture(r, options))
            .pipe(Effect.map((v) => Buffer.from(v.data, "base64"))),
        answer: (id, a, response) =>
          this.connections
            .withClient(route, (c) => rpc(c).answer({ id, assignment: a, response }, options))
            .pipe(Effect.asVoid),
      };
      return yield* collectWorkerReport(controller, assignment, actor);
    },
  );
}
