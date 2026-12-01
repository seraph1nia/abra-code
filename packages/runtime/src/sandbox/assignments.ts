import { workerAssignmentRole as assignmentRole } from "@abracode/contracts/workflow/worker-report";
import { Effect } from "effect";
import type { SessionId } from "@abracode/contracts/identities";
import type { ActorRoute } from "../storage/contracts.ts";
import type { Execution, Role } from "../domain.ts";
import { CrewError, ensure } from "../domain.ts";
import type { Records } from "../storage/store.ts";
import { canonicalJSON } from "../presentation/identity.ts";

/** Retained wire shape. It is never normalized or rewritten by a read. */
export type Route = typeof ActorRoute.Type;
export type SandboxIdentity = Pick<
  Route,
  "environment" | "name" | "profile_uid" | "template_uid" | "ax"
> & {
  uid: Route["assignment"]["actor_uid"];
};
export type AssignmentDisposition =
  | "active"
  | "historical"
  | "retired"
  | NonNullable<Route["stopped"]>;
export type SessionSelection =
  | { kind: "central" }
  | { kind: "preparing"; role: Role }
  | { kind: "unavailable"; reason: string }
  | {
      kind: "worker";
      execution: Execution;
      route: Route;
      role: Role;
      disposition: AssignmentDisposition;
    };

/** The sole compatibility default for a retained worker assignment. */
export { workerAssignmentRole as assignmentRole } from "@abracode/contracts/workflow/worker-report";
export const sandboxIdentity = (route: Route): SandboxIdentity => ({
  environment: route.environment,
  name: route.name,
  ...(route.profile_uid && { profile_uid: route.profile_uid }),
  ...(route.template_uid && { template_uid: route.template_uid }),
  uid: route.assignment.actor_uid,
  ...(route.ax && { ax: route.ax }),
});
export const assignmentRoutes = (e: Execution): readonly Route[] =>
  e.sandbox_actor ? [...e.sandbox_actor.earlier, e.sandbox_actor.current] : [];

/** Derived selection, not a second registry. Historical generations remain inspectable. */
export function selectAssignment(e: Execution | undefined, session: SessionId): SessionSelection {
  if (!e) return { kind: "central" };
  const routes = assignmentRoutes(e);
  const selected = routes.filter((r) => r.assignment.session_id === session);
  const unavailable = (reason: string): SessionSelection => ({ kind: "unavailable", reason });
  const roles = (["explore", "apply", "review", "research"] as const).filter(
    (r) =>
      e[`${r}_session_id`] === session ||
      (e.session_intent?.id === session && e.session_intent.role === r),
  );
  if (
    !selected.length &&
    e.session_intent?.id === session &&
    e.session_intent.prompt &&
    !e.session_intent.native_started &&
    roles.every((role) => role === e.session_intent?.role)
  )
    return { kind: "preparing", role: e.session_intent.role };
  if (selected.length !== 1) return unavailable("Worker session has no unambiguous actor route");
  const route = selected[0],
    a = route.assignment;
  if (
    route.environment.mode === "ax" &&
    (!route.ax ||
      route.ax.installation_uid !== route.environment.installation_uid ||
      route.ax.atespace !== route.environment.atespace)
  )
    return unavailable("AX assignment lacks its original installation and Task custody");
  if (
    a.issue_id !== e.issue_id ||
    a.execution_id !== e.execution_id ||
    a.generation > e.control_generation
  )
    return unavailable("Retained worker identity or generation conflicts with its execution");
  if (
    routes.some(
      (r) =>
        (r.name === route.name || r.assignment.actor_uid === a.actor_uid) &&
        (r.name !== route.name ||
          r.assignment.actor_uid !== a.actor_uid ||
          r.profile_uid !== route.profile_uid ||
          r.template_uid !== route.template_uid ||
          canonicalJSON(r.ax) !== canonicalJSON(route.ax) ||
          canonicalJSON(r.environment) !== canonicalJSON(route.environment)),
    )
  )
    return unavailable("Retained sandbox name, UID, template or environment conflicts");
  const current = e.sandbox_actor?.current === route;
  if (current && !route.stopped && !route.retired && a.generation !== e.control_generation)
    return unavailable("Current worker generation differs from its execution");
  const role = assignmentRole(a);
  if (roles.some((r) => r !== role))
    return unavailable("Worker session has conflicting role assignments");
  return {
    kind: "worker",
    execution: e,
    route,
    role,
    disposition: route.retired ? "retired" : (route.stopped ?? (current ? "active" : "historical")),
  };
}

export class AssignmentResolver {
  constructor(readonly records: Records) {}
  select = (session: SessionId) =>
    this.records.workerAssignment(session).pipe(Effect.map((e) => selectAssignment(e, session)));
  route = (session: SessionId) =>
    this.select(session).pipe(
      Effect.flatMap((selection) =>
        selection.kind === "unavailable"
          ? Effect.fail(
              new CrewError(
                "SANDBOX_IDENTITY",
                selection.reason + ". Reconcile the assigned execution.",
              ),
            )
          : Effect.succeed(selection.kind === "worker" ? selection.route : undefined),
      ),
    );
  assertOwned = (expected: Route) =>
    this.select(expected.assignment.session_id).pipe(
      Effect.flatMap((s) =>
        s.kind === "worker" &&
        canonicalJSON(s.route.assignment) === canonicalJSON(expected.assignment) &&
        canonicalJSON(sandboxIdentity(s.route)) === canonicalJSON(sandboxIdentity(expected)) &&
        s.route.stopped === expected.stopped &&
        s.route.retired === expected.retired
          ? Effect.void
          : Effect.fail(
              new CrewError("SANDBOX_IDENTITY", "The actor assignment changed during operation"),
            ),
      ),
    );
  assertActive = (expected: Route) =>
    this.select(expected.assignment.session_id).pipe(
      Effect.flatMap((selection) =>
        selection.kind === "worker" &&
        selection.disposition === "active" &&
        !selection.execution.stop_status &&
        canonicalJSON(selection.route.assignment) === canonicalJSON(expected.assignment) &&
        canonicalJSON(sandboxIdentity(selection.route)) === canonicalJSON(sandboxIdentity(expected))
          ? Effect.succeed(selection.execution)
          : Effect.fail(
              new CrewError(
                "SANDBOX_IDENTITY",
                "The actor assignment changed. Reconcile the issue before retrying.",
              ),
            ),
      ),
    );
  replace = Effect.fn("AssignmentResolver.replace")(
    { self: this },
    function* (expected: Route, next: Route) {
      const e = yield* this.records.execution(expected.assignment.issue_id);
      if (e?.execution_id !== expected.assignment.execution_id)
        return yield* new CrewError("SANDBOX_IDENTITY", "Execution no longer owns this assignment");
      yield* this.records.commitOwned(e, (current) => {
        const actor = current.sandbox_actor;
        const selection = selectAssignment(
          current.setup ? undefined : current,
          expected.assignment.session_id,
        );
        ensure(
          actor && selection.kind === "worker",
          "SANDBOX_IDENTITY",
          "Actor assignment missing or conflicting",
        );
        const prior = selection.route;
        ensure(
          canonicalJSON(prior.assignment) === canonicalJSON(expected.assignment) &&
            canonicalJSON(sandboxIdentity(prior)) === canonicalJSON(sandboxIdentity(expected)) &&
            prior.stopped === expected.stopped &&
            prior.retired === expected.retired,
          "SANDBOX_IDENTITY",
          "Actor assignment changed during operation",
        );
        return {
          sandbox_actor:
            actor.current === prior
              ? { ...actor, current: next }
              : {
                  ...actor,
                  earlier: actor.earlier.map((r) => (r === prior ? next : r)),
                },
        };
      });
    },
  );
}
