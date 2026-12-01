import { Effect, Schedule } from "effect";
import type { SessionId } from "@abracode/contracts/identities";
import type { Records } from "../storage/store.ts";
import { CrewError, type Execution } from "../domain.ts";
import type { Route } from "./assignments.ts";
import { actorLocation } from "./workspace.ts";
import { sandboxIO } from "./substrate.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import type { AssignmentConnections } from "./connections.ts";
import type { SandboxPreviews } from "./previews.ts";
import type { SandboxEvidence } from "./evidence.ts";
const { directory } = actorLocation;
/** Owns stop/drain/suspend ordering and retained lifecycle dispositions. */
export class AssignmentLifecycle {
  constructor(
    readonly records: Records,
    readonly connections: AssignmentConnections,
    readonly previews: SandboxPreviews,
    readonly evidence: SandboxEvidence,
  ) {}
  stopSession = Effect.fn("AssignmentLifecycle.stopSession")(
    { self: this },
    function* (e: Execution, session: SessionId, reason: "paused" | "interrupted") {
      const route = yield* this.connections.route(session);
      if (!route && reason === "interrupted") {
        if (e.configuration_snapshot?.sandbox?.mode === "ax" && e.session_intent?.id === session)
          return yield* new CrewError(
            "AX_CUSTODY_UNCERTAIN",
            "The AX preparation intent has no confirmed Task receipt. Reconcile its original creation before releasing custody or capacity.",
          );
        return;
      }
      if (
        !route ||
        route.assignment.execution_id !== e.execution_id ||
        route.assignment.issue_id !== e.issue_id ||
        (reason === "paused" &&
          (route.assignment.actor_uid !== e.sandbox_actor?.current.assignment.actor_uid ||
            route.assignment.prompt_id !== e.prompt_id))
      )
        return yield* new CrewError("SANDBOX_IDENTITY", "The paused actor assignment changed");
      yield* this.stop(route, reason);
    },
  );
  stop = Effect.fn("Sandbox.stop")(
    { self: this },
    function* (route: Route, reason: "completed" | "interrupted" | "paused") {
      if (route.stopped || (yield* this.connections.route(route.assignment.session_id))?.stopped)
        return;
      yield* this.connections.resolver.assertOwned(route);
      const connection = this.connections.connection(route);
      connection.stopping = true;
      this.previews.revoke(route.assignment.session_id);
      yield* connection.close;
      yield* connection.requests.withPermits(32)(
        Effect.gen({ self: this }, function* () {
          if ((yield* this.connections.route(route.assignment.session_id))?.stopped) return;
          const session_id = route.assignment.session_id;
          // Pausing preserves the in-flight native execution inside the suspended VM.
          yield* this.evidence
            .retain(route, reason !== "paused")
            .pipe(
              Effect.catch((error) =>
                Effect.logWarning(
                  "Sandbox evidence unavailable; suspending without retirement authority",
                  error.code,
                ),
              ),
            );
          yield* sandboxIO(() =>
            this.connections.substrate(route.environment).suspend({
              name: route.name,
              uid: route.assignment.actor_uid,
              ...(route.ax && { ax: route.ax }),
            }),
          );
          yield* this.connections.resolver.replace(route, { ...route, stopped: reason });
          this.connections.forget(session_id);
        }),
      );
    },
  );
  resume = Effect.fn("Sandbox.resume")(
    { self: this },
    function* (e: Execution, session: SessionId) {
      const route = yield* this.connections.route(session);
      if (
        !route ||
        route.retired ||
        (route.stopped && route.stopped !== "paused") ||
        route.assignment.actor_uid !== e.sandbox_actor?.current.assignment.actor_uid ||
        route.assignment.execution_id !== e.execution_id ||
        route.assignment.generation !== e.control_generation ||
        route.assignment.prompt_id !== e.prompt_id
      )
        return yield* new CrewError(
          "SANDBOX_IDENTITY",
          "Resume requires the original suspended assignment",
        );
      const substrate = this.connections.substrate(route.environment);
      const actor = {
        name: route.name,
        uid: route.assignment.actor_uid,
        ...(route.ax && { ax: route.ax }),
      };
      yield* this.evidence.archive.invalidate(route);
      yield* sandboxIO(() => substrate.resume(actor));
      yield* substrate
        .withClient(actor, (client) =>
          nativeDomain(client.session)
            .get({ sessionID: session })
            .pipe(
              Effect.flatMap((info) =>
                info.id === session && info.location.directory === directory
                  ? Effect.void
                  : Effect.fail(
                      new CrewError(
                        "SANDBOX_IDENTITY",
                        "The resumed server has a different session",
                      ),
                    ),
              ),
            ),
        )
        .pipe(Effect.retry({ times: 10, schedule: Schedule.spaced("500 millis") }));
      yield* this.records.ownedSnapshot(e);
      const { stopped: _paused, ...active } = route;
      yield* this.connections.resolver.replace(route, active);
      yield* this.connections.observe(active);
    },
  );
  retire = Effect.fn("Sandbox.retire")({ self: this }, function* (e: Execution) {
    const actor = e.sandbox_actor;
    if (!actor) return;
    const allRoutes = [...actor.earlier, actor.current];
    const routes = allRoutes.filter((route) => !route.retired);
    const pendingActors = new Set(routes.map((route) => route.assignment.actor_uid));
    const preservationRoutes = allRoutes.filter((route) =>
      pendingActors.has(route.assignment.actor_uid),
    );
    if (routes.some((route) => !route.stopped))
      return yield* new CrewError(
        "SANDBOX_STOP_UNCONFIRMED",
        "Actor retirement requires a confirmed stop",
      );
    // Recover archives for all sessions before deleting even the first shared actor.
    for (const route of preservationRoutes) {
      const retained = yield* this.evidence.archive.assertComplete(route).pipe(Effect.result);
      if (retained._tag === "Success") continue;
      yield* this.records.ownedSnapshot(e);
      yield* this.connections.resolver.assertOwned(route);
      const substrate = this.connections.substrate(route.environment);
      const resource = {
        name: route.name,
        uid: route.assignment.actor_uid,
        ...(route.ax && { ax: route.ax }),
      };
      yield* sandboxIO(() => substrate.resume(resource));
      yield* substrate
        .withClient(resource, (client) => this.evidence.archive.capture(route, client, true))
        .pipe(
          Effect.timeout("30 seconds"),
          Effect.mapError(CrewError.from),
          Effect.matchEffect({
            onFailure: (error) =>
              sandboxIO(() => substrate.suspend(resource)).pipe(Effect.andThen(Effect.fail(error))),
            onSuccess: () => sandboxIO(() => substrate.suspend(resource)),
          }),
          Effect.onInterrupt(() => sandboxIO(() => substrate.suspend(resource)).pipe(Effect.orDie)),
        );
      yield* this.evidence.archive.assertComplete(route);
    }
    const retired = new Set<string>();
    for (const route of routes) {
      yield* this.records.ownedSnapshot(e);
      yield* this.connections.resolver.assertOwned(route);
      this.previews.revoke(route.assignment.session_id);
      yield* this.evidence.archive.assertComplete(route);
      if (!retired.has(route.assignment.actor_uid)) {
        yield* sandboxIO(() =>
          this.connections.substrate(route.environment).retire({
            name: route.name,
            uid: route.assignment.actor_uid,
            ...(route.ax && { ax: route.ax }),
            template_uid: route.template_uid,
          }),
        );
        retired.add(route.assignment.actor_uid);
      }
      yield* this.connections.resolver.replace(route, { ...route, retired: true });
    }
  });
}
