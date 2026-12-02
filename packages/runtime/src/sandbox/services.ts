import type { TeamSessions } from "../web/team-sessions.ts";
import { SandboxAccess } from "./access.ts";
import { verifyRemote, reconcileVerifier } from "./verifier.ts";
import { initializeProject } from "./project.ts";
import { readWorkerInventory } from "./inventory.ts";
import { Effect } from "effect";
import type { Records } from "../storage/store.ts";
import type { CodingExecution } from "../workflow/coding-execution.ts";
import type { SandboxObservation } from "../workflow/sandbox-observation.ts";
import { AssignmentResolver } from "./assignments.ts";
import { AssignmentConnections } from "./connections.ts";
import { SandboxEvidence } from "./evidence.ts";
import { AssignmentLifecycle } from "./lifecycle.ts";
import { CodingWorkspace } from "./coding-workspace.ts";
import { SandboxPreviews } from "./previews.ts";
import { SandboxReports } from "./reports.ts";

/** Composition only: each operation remains bound to its policy/resource owner. */
export function sandboxServices(
  records: Records,
  access = new SandboxAccess(),
  viewers?: TeamSessions,
) {
  const resolver = new AssignmentResolver(records);
  const connections = new AssignmentConnections(resolver, access);
  const previews = new SandboxPreviews(records, connections.stopping, connections.tasks, viewers);
  const evidence = new SandboxEvidence(records, connections);
  const lifecycle = new AssignmentLifecycle(records, connections, previews, evidence);
  const workspace = new CodingWorkspace(records, connections, lifecycle);
  const reports = new SandboxReports(records, connections, evidence.archive);
  const execution: CodingExecution = {
    reconcileVerification: (e) => reconcileVerifier(records, e, access),
    verify: (e) => verifyRemote(records, e, access),
    initializeProject: (e) => initializeProject(records, e, access),
    prepare: workspace.prepare,
    adopt: workspace.adopt,
    finishRole: workspace.finishRole,
    assertClean: workspace.assertClean,
    reviewGuidance: workspace.reviewGuidance,
    resume: lifecycle.resume,
    stop: lifecycle.stopSession,
    retire: lifecycle.retire,
  };
  const observation: SandboxObservation = {
    inventory: (projects, executions) =>
      readWorkerInventory(projects, executions, connections.tasks),
    diff: evidence.diff,
    history: evidence.history,
    retainedSession: evidence.retainedSession,
    preview: previews.status,
  };
  const close = Effect.promise(() => previews.close()).pipe(
    Effect.andThen(connections.close),
    Effect.ensuring(Effect.sync(() => access.close())),
  );
  return {
    resolver,
    connections,
    previews,
    evidence,
    lifecycle,
    workspace,
    reports,
    execution,
    observation,
    close,
  };
}
export type SandboxServices = ReturnType<typeof sandboxServices>;
