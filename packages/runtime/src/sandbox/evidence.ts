import {
  WorkerHistoryPageSchema,
  type WorkerHistoryQuery,
} from "@abracode/contracts/web/worker-history";
import { timestamp } from "@abracode/contracts/identities";

import { observeDiff, ObservedDiff, projectDiff } from "./diff.ts";
import type { DiffScope } from "@abracode/contracts/visibility/document-contracts";
import type { RelativePath } from "@abracode/contracts/identities";
import { transcriptKey, workerHistoryPage } from "../opencode/worker-history.ts";

import { Effect } from "effect";

import { StorageKey, type SessionId } from "@abracode/contracts/identities";

import { CrewError, type Execution } from "../domain.ts";
import type { Records } from "../storage/store.ts";
import { decode } from "../decode.ts";

import { assignmentRoutes, assignmentRole, selectAssignment, type Route } from "./assignments.ts";

import { SandboxHistory } from "./history.ts";

import { AssignmentConnections } from "./connections.ts";
const diffKey = (assignment: Route["assignment"], scope: DiffScope) =>
  StorageKey.make(
    "sandbox/diffs/" +
      (scope === "session"
        ? assignment.session_id
        : assignment.execution_id + "/" + assignment.actor_uid) +
      "/" +
      scope,
  );
/** Owns bounded controller observations; stopped reads do not connect to actors. */
export class SandboxEvidence {
  readonly archive: SandboxHistory;
  constructor(
    readonly records: Records,
    readonly connections: AssignmentConnections,
  ) {
    this.archive = new SandboxHistory(connections);
  }
  history = Effect.fn("SandboxEvidence.history")(
    { self: this },
    function* (query: typeof WorkerHistoryQuery.Type) {
      const selection = yield* this.connections.resolver.select(query.session_id);
      if (selection.kind === "central") return undefined;
      if (selection.kind === "preparing")
        return yield* new CrewError("SANDBOX_IDENTITY", "The worker session is still preparing");
      if (selection.kind === "unavailable")
        return yield* new CrewError("SANDBOX_IDENTITY", selection.reason);
      const { route } = selection;
      if (route.assignment.issue_id !== query.issue_id)
        return yield* new CrewError(
          "INVALID_SELECTION",
          "The task does not own this worker session",
        );
      if (route.stopped || route.retired) {
        const archived = yield* this.archive.read(route, query);
        if (archived) return archived;
        const retained = yield* this.records.store.get(transcriptKey(query.session_id));
        return retained
          ? yield* decode(WorkerHistoryPageSchema, retained, "Retained worker transcript")
          : {
              session_id: query.session_id,
              observed_at: yield* timestamp,
              messages: [],
              source: "unavailable" as const,
            };
      }
      return yield* this.connections.withClient(route, (client) =>
        workerHistoryPage(client, query),
      );
    },
  );
  retainedSession = (e: Execution, session: SessionId) =>
    this.connections.resolver
      .select(session)
      .pipe(
        Effect.map(
          (s) =>
            s.kind === "worker" &&
            !!s.route.stopped &&
            s.route.assignment.issue_id === e.issue_id &&
            s.route.assignment.execution_id === e.execution_id,
        ),
      );
  diff = Effect.fn("Sandbox.diff")(
    { self: this },
    function* (
      e: Execution,
      scope: DiffScope,
      file?: RelativePath,
      filesOnly = false,
      selectedSession?: SessionId,
    ) {
      const session = e.sandbox_actor?.current.assignment?.session_id ?? e.apply_session_id;
      const route = session && (yield* this.connections.route(session));
      if (
        !route ||
        !e.base_commit ||
        route.assignment.issue_id !== e.issue_id ||
        route.assignment.execution_id !== e.execution_id ||
        route.assignment.actor_uid !== e.sandbox_actor?.current.assignment.actor_uid
      )
        return yield* new CrewError(
          "SANDBOX_IDENTITY",
          "No assigned actor observation is available",
        );
      const base = e.base_commit;
      const writerRoutes = assignmentRoutes(e).filter(
        (r) => r.assignment.actor_uid === route.assignment.actor_uid,
      );
      const selected =
        selectedSession && scope === "session"
          ? writerRoutes.find(
              (r) =>
                r.assignment.session_id === selectedSession &&
                selectAssignment(e, selectedSession).kind === "worker",
            )
          : route;
      if (!selected)
        return yield* new CrewError(
          "SANDBOX_IDENTITY",
          "Select a session from this issue workspace",
        );
      const sessions = {
        selected: selected.assignment.session_id,
        options: writerRoutes.map((r) => ({
          id: r.assignment.session_id,
          role: assignmentRole(r.assignment),
        })),
      };
      const retainedKey = diffKey(selected.assignment, scope);
      const assertCurrent = () =>
        Effect.gen({ self: this }, function* () {
          const current = yield* this.records.execution(e.issue_id);
          if (
            !current ||
            current.execution_id !== e.execution_id ||
            current.control_generation !== e.control_generation ||
            current.base_commit !== base ||
            current.sandbox_actor?.current.assignment.actor_uid !== route.assignment.actor_uid ||
            (current.sandbox_actor?.current.assignment?.session_id ?? current.apply_session_id) !==
              session ||
            current.sandbox_actor?.candidate?.head !== e.sandbox_actor?.candidate?.head ||
            current.delivered_commit !== e.delivered_commit ||
            current.stop_status !== e.stop_status
          )
            return yield* new CrewError(
              "SANDBOX_IDENTITY",
              "The issue assignment changed during the diff read",
            );
        });
      if (
        !route.stopped &&
        !route.retired &&
        !e.stop_status &&
        route.assignment.generation === e.control_generation
      ) {
        const result = yield* this.connections
          .withClient(route, (client) =>
            Effect.gen({ self: this }, function* () {
              const observed = yield* observeDiff(client, selected.assignment, base, scope, file);
              yield* this.records.coordinateCommit(() =>
                Effect.gen({ self: this }, function* () {
                  yield* assertCurrent();
                  if (file) return;
                  const prior = yield* this.records.store.get(retainedKey);
                  if (
                    !prior ||
                    (yield* decode(ObservedDiff, prior, "Retained sandbox diff")).at <= observed.at
                  )
                    yield* this.records.store.set(retainedKey, observed);
                }),
              );
              return { ...projectDiff(observed, "Live sandbox", file, filesOnly), sessions };
            }),
          )
          .pipe(Effect.result);
        if (result._tag === "Success") return result.success;
        yield* assertCurrent();
        if (!(yield* this.records.store.get(retainedKey))) return yield* result.failure;
      }
      const raw = yield* this.records.store.get(retainedKey);
      if (!raw)
        return yield* new CrewError(
          "DIFF_UNAVAILABLE",
          "No diff was retained for this assignment and comparison",
        );
      const observed = yield* decode(ObservedDiff, raw, "Retained sandbox diff");
      yield* assertCurrent();
      return { ...projectDiff(observed, "Last observed", file, filesOnly), sessions };
    },
  );
  retain = Effect.fn("SandboxEvidence.retain")(
    { self: this },
    function* (route: Route, final = true) {
      const session_id = route.assignment.session_id;
      const execution = yield* this.records.execution(route.assignment.issue_id);
      const base = execution?.base_commit;
      if (
        base &&
        execution.execution_id === route.assignment.execution_id &&
        route.assignment.role !== "review"
      ) {
        yield* this.connections
          .substrate(route.environment)
          .withClient(
            {
              name: route.name,
              uid: route.assignment.actor_uid,
              ...(route.ax && { ax: route.ax }),
            },
            (client) =>
              observeDiff(client, route.assignment, base, "all").pipe(
                Effect.flatMap((observed) =>
                  this.records.coordinateCommit(() =>
                    this.connections.resolver
                      .assertOwned(route)
                      .pipe(
                        Effect.andThen(
                          this.records.store.set(diffKey(route.assignment, "all"), observed),
                        ),
                      ),
                  ),
                ),
              ),
          )
          .pipe(
            Effect.timeout("10 seconds"),
            Effect.catch((error) =>
              Effect.logWarning("Could not retain final sandbox diff", session_id, error._tag),
            ),
          );
      }
      // Stop must remain available even when durable capture fails. Retirement checks the receipt.
      yield* this.connections
        .substrate(route.environment)
        .withClient(
          { name: route.name, uid: route.assignment.actor_uid, ...(route.ax && { ax: route.ax }) },
          (client) => this.archive.capture(route, client, final),
        )
        .pipe(
          Effect.timeout(final ? "30 seconds" : "5 seconds"),
          Effect.catch((error) =>
            Effect.logWarning(
              "Worker history incomplete; retirement blocked",
              session_id,
              error._tag,
            ),
          ),
        );
    },
  );
}
