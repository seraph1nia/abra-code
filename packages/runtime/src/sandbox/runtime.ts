import { Effect } from "effect";
import type { OpenCodeClient } from "@opencode/client/effect";
import type { SessionId } from "@abracode/contracts/identities";
import type { NativeRuntime, Runtime } from "../opencode/runtime.ts";
import { observePromptAdmissions, observeSession } from "../opencode/session-observer.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import { CrewError } from "../domain.ts";
import { workerPermissions } from "../opencode/role-policy.ts";
import { workerProfile } from "../config/snapshot.ts";
import { actorLocation } from "./workspace.ts";
import type { Route } from "./assignments.ts";
import { assignmentRole } from "./assignments.ts";
import type { SandboxServices } from "./services.ts";
import type { Config } from "../domain.ts";
import { workerBrowserDirectory } from "@abracode/contracts/workflow/worker-report";

/** Select a native session transport by its durable controller-issued session ID. */
export function sandboxRuntime(
  local: NativeRuntime,
  sandbox: SandboxServices,
  config: Config,
): Runtime {
  const { connections, resolver, workspace, lifecycle } = sandbox;
  function dispatch<A>(
    id: SessionId,
    worker: (route: Route) => Effect.Effect<A, CrewError>,
    central: () => Effect.Effect<A, CrewError>,
  ) {
    return resolver.select(id).pipe(
      Effect.flatMap((selection) => {
        switch (selection.kind) {
          case "central":
            return central();
          case "worker":
            return worker(selection.route);
          case "preparing":
            return Effect.fail(
              new CrewError(
                "SANDBOX_IDENTITY",
                "Worker session has no actor route yet. Complete retained preparation before native admission.",
              ),
            );
          case "unavailable":
            return Effect.fail(
              new CrewError(
                "SANDBOX_IDENTITY",
                selection.reason + ". Reconcile the assigned execution.",
              ),
            );
        }
      }),
    );
  }
  function routed<A>(
    id: SessionId,
    remote: (client: OpenCodeClient, route: Route) => Effect.Effect<A, CrewError>,
    fallback: () => Effect.Effect<A, CrewError>,
  ) {
    return dispatch(
      id,
      (route) => connections.withClient(route, (c) => remote(c, route)),
      fallback,
    );
  }

  const runtime: Runtime = {
    ensureProposalReader: local.ensureProposalReader,
    readProposalReport: local.readProposalReport,
    managementSession: local.managementSession,
    requestDisposition: local.requestDisposition,
    disposition: local.disposition,
    project: local.project,
    supervisorModel: local.supervisorModel,
    notify: local.notify,
    requestQuestion: local.requestQuestion,
    questionAnswer: local.questionAnswer,
    requestApproval: local.requestApproval,
    approval: local.approval,
    coding: sandbox.execution,
    observation: sandbox.observation,
    preflight: (e) =>
      e.setup
        ? Effect.fail(new CrewError("SANDBOX_ASSIGNMENT", "Setup has no model worker session"))
        : workspace.inventory(e),
    createSession: (e, role, id) =>
      routed(
        id,
        (c, r) =>
          Effect.gen(function* () {
            if (
              e.setup ||
              r.assignment.execution_id !== e.execution_id ||
              role !== assignmentRole(r.assignment)
            )
              return yield* new CrewError(
                "SANDBOX_ASSIGNMENT",
                "Session creation differs from actor assignment",
              );
            const profile = workerProfile(e, role, config);
            const input = {
              id,
              title: e.issue_id + " · " + role,
              location: actorLocation,
              agent: profile?.agent ?? e.configuration_snapshot?.definitions?.[role]?.id,
              model: profile?.model ?? e.worker_model,
              permissions: workerPermissions(
                role,
                e.configuration_snapshot?.definitions?.[role],
                e.openspec_change,
                [actorLocation.directory, workerBrowserDirectory(r.assignment)],
              ),
              metadata: { abracode: { issue_id: e.issue_id, execution_id: e.execution_id, role } },
            };
            const created = yield* nativeDomain(c.session).create(input);
            if (created.id !== id || created.location.directory !== actorLocation.directory)
              return yield* new CrewError("SESSION_LOCATION", "Unexpected actor session identity");
            return id;
          }),
        () =>
          Effect.fail(
            new CrewError(
              "SANDBOX_ASSIGNMENT",
              "Provision the assigned actor before creating its session",
            ),
          ),
      ),
    refreshPermissions: (e, role, id) =>
      routed(
        id,
        (c, r) =>
          nativeDomain(c.session)
            .update({
              sessionID: id,
              permissions: workerPermissions(
                role,
                e.configuration_snapshot?.definitions?.[role],
                e.openspec_change,
                [actorLocation.directory, workerBrowserDirectory(r.assignment)],
              ),
            })
            .pipe(Effect.asVoid),
        () =>
          Effect.fail(
            new CrewError("SANDBOX_ASSIGNMENT", "No actor route for worker session permissions"),
          ),
      ),
    switchAgent: (id, agent) =>
      routed(
        id,
        (c) => nativeDomain(c.session).switchAgent({ sessionID: id, agent }).pipe(Effect.asVoid),
        () => local.switchAgent(id, agent),
      ),
    switchModel: (id, model) =>
      routed(
        id,
        (c) => nativeDomain(c.session).switchModel({ sessionID: id, model }).pipe(Effect.asVoid),
        () => local.switchModel(id, model),
      ),
    session: (id, prompt) =>
      dispatch(
        id,
        (route) => {
          if (route.stopped)
            return Effect.succeed({
              id,
              directory: actorLocation.directory,
              busy: false,
              outcome:
                route.stopped === "completed" ? ("succeeded" as const) : ("interrupted" as const),
            });
          return connections.withOwnedClient(route, (c) =>
            observeSession(c.session, resolver.records.store, c, id, prompt),
          );
        },
        () => local.session(id, prompt),
      ),
    sessionOwner: (id) =>
      routed(
        id,
        (c, r) =>
          nativeDomain(c.session)
            .get({ sessionID: id })
            .pipe(
              Effect.map((s) => ({
                directory: s.location.directory,
                agent: s.agent,
                metadata: s.metadata,
                issue_id: r.assignment.issue_id,
              })),
            ),
        () => local.sessionOwner(id),
      ),
    promptAdmissions: (id, requests) =>
      routed(
        id,
        (c) => observePromptAdmissions(c.session, c, id, requests),
        () => local.promptAdmissions(id, requests),
      ),
    promptAdmission: (id, prompt, text) =>
      runtime
        .promptAdmissions(id, [{ prompt_id: prompt, prompt: text }])
        .pipe(Effect.map((m) => m.get(prompt)!)),
    prompt: (id, text, message, steer) =>
      routed(
        id,
        (c) =>
          nativeDomain(c.session)
            .prompt({
              sessionID: id,
              id: message,
              text,
              delivery: steer ? "steer" : "queue",
              metadata: { source: "abracode" },
            })
            .pipe(Effect.asVoid),
        () => local.prompt(id, text, message, steer),
      ),
    interrupt: (id, prompt, additional) =>
      dispatch(
        id,
        (route) => {
          if (route.stopped) return Effect.void;
          return connections
            .withOwnedClient(route, (c) =>
              Effect.gen(function* () {
                const owned = new Set([prompt, ...(additional ?? [])]);
                const inbox = nativeDomain(c.session.inbox);
                for (const item of yield* inbox.list({ sessionID: id }))
                  if (owned.has(item.id)) yield* inbox.cancel({ sessionID: id, inboxID: item.id });
                yield* nativeDomain(c.session).interrupt({ sessionID: id, resume: false });
                yield* nativeDomain(c.experimental.session).wait({ sessionID: id });
                if (
                  (yield* inbox.list({ sessionID: id })).some((item) => owned.has(item.id)) ||
                  (yield* nativeDomain(c.session).active())[id]
                )
                  return yield* new CrewError("WRITER_BUSY", "Remote stop is unconfirmed");
              }),
            )
            .pipe(Effect.andThen(lifecycle.stop(route, "interrupted")));
        },
        () => local.interrupt(id, prompt, additional),
      ),
    promptOrigin: (id, message) =>
      routed(
        id,
        (c) =>
          nativeDomain(c.session)
            .context({ sessionID: id })
            .pipe(
              Effect.map(
                (messages) =>
                  messages
                    .slice(0, messages.findIndex((m) => m.id === message) + 1)
                    .findLast((m) => m.type === "user")?.id,
              ),
            ),
        () => local.promptOrigin(id, message),
      ),
  };
  return runtime;
}
