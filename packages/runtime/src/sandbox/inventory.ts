import { SandboxAccess } from "./access.ts";
import { Clock, Effect } from "effect";
import type { CodingEnvironment } from "../config/contracts.ts";
import type { ManagedExecution, Project } from "../domain.ts";
import type { WorkerInventory } from "@abracode/contracts/web/worker-inventory";
import { sha256Json } from "../digest.ts";
import { sandboxRole, workerSessionID } from "../workflow/worker-assignment.ts";
import type { Substrate } from "./substrate.ts";
import { codingInfrastructure } from "./ax.ts";

type Environment = typeof CodingEnvironment.Type;
type Pool = {
  environment: Environment;
  repositories: Set<string>;
  owners: Map<string, { issue: string; purpose: "Issue workspace" | "Review" | "Verification" }>;
};
type Reader = Pick<Substrate, "listActorStates" | "listWorkerPods">;

function assignmentStatus(e: ManagedExecution) {
  if (e.stop_status === "confirmed") return "stopped";
  if (e.stop_status === "requested") return "stopping";
  if (e.capacity_wait) return "waiting for capacity";
  return e.capacity_reservation?.status ?? (e.capacity_observed_idle ? "idle" : e.current_phase);
}

function workerAssignment(e: ManagedExecution): WorkerInventory["assignments"][number] | undefined {
  const role =
    e.capacity_wait?.role ??
    e.capacity_reservation?.role ??
    e.session_intent?.role ??
    e.active_role;
  if (!role) return;
  const session = e.session_intent?.role === role ? e.session_intent.id : workerSessionID(e, role);
  return {
    issue: e.issue_id,
    repository: e.repository_id,
    role,
    status: assignmentStatus(e),
    runtime: sandboxRole(e, role)
      ? e.configuration_snapshot?.sandbox?.mode === "ax"
        ? "AX"
        : "Substrate"
      : "Local",
    ...(session && { session }),
  };
}

const readInventory = Effect.fn("Sandbox.readWorkerInventory")(function* (
  projects: readonly Pick<Project, "id" | "coding_execution">[],
  executions: readonly ManagedExecution[],
  reader: (environment: Environment) => Reader,
) {
  const pools = new Map<string, Pool>();
  function register(environment: Environment, repository: string) {
    const key = sha256Json(
      environment.mode === "ax"
        ? ["ax", environment.installation_uid, environment.atespace, environment.ax_port]
        : [environment.state_directory, environment.api_port ?? 18443],
    );
    const pool: Pool = pools.get(key) ?? {
      environment,
      repositories: new Set<string>(),
      owners: new Map(),
    };
    pool.repositories.add(repository);
    pools.set(key, pool);
    return pool;
  }
  for (const project of projects) {
    const environment = project.coding_execution;
    if (environment) register(environment, project.id);
  }
  const assignments: Array<WorkerInventory["assignments"][number]> = [];
  for (const e of executions) {
    if (e.current_phase === "completed") continue;
    const env = e.configuration_snapshot?.sandbox;
    if (env) {
      const pool = register(env, e.repository_id);
      if (e.sandbox_actor) {
        for (const route of [...e.sandbox_actor.earlier, e.sandbox_actor.current]) {
          if (!route.retired)
            pool.owners.set(route.assignment.actor_uid, {
              issue: e.issue_id,
              purpose: route.assignment.role === "review" ? "Review" : "Issue workspace",
            });
        }
      }
      const custody = e.verifier_custody;
      if (custody?.actor && custody.state !== "retired")
        pool.owners.set(custody.actor.uid, { issue: e.issue_id, purpose: "Verification" });
      if (e.sandbox_checks)
        pool.owners.set(e.sandbox_checks.actor_uid, { issue: e.issue_id, purpose: "Verification" });
    }
    const assignment = workerAssignment(e);
    if (assignment) assignments.push(assignment);
  }
  const environments = yield* Effect.forEach(
    [...pools],
    ([id, pool]) =>
      Effect.promise(async () => {
        const client = reader(pool.environment);
        const [workers, actors] = await Promise.allSettled([
          client.listWorkerPods(),
          client.listActorStates(),
        ]);
        return {
          id,
          repositories: [...pool.repositories].sort(),
          workers: workers.status === "fulfilled" ? workers.value : null,
          actors:
            actors.status === "fulfilled"
              ? actors.value.map((actor) => ({ ...actor, ...pool.owners.get(actor.uid) }))
              : null,
        };
      }),
    { concurrency: 4 },
  );
  return {
    observed_at: new Date(yield* Clock.currentTimeMillis).toISOString(),
    assignments: assignments.sort((a, b) => a.issue.localeCompare(b.issue)),
    environments: environments.sort(
      (a, b) =>
        a.repositories.join().localeCompare(b.repositories.join()) || a.id.localeCompare(b.id),
    ),
  } satisfies WorkerInventory;
});

export function readWorkerInventory(
  projects: readonly Pick<Project, "id" | "coding_execution">[],
  executions: readonly ManagedExecution[],
  reader?: (environment: Environment) => Reader,
) {
  if (reader) return readInventory(projects, executions, reader);
  return Effect.scoped(
    Effect.acquireRelease(
      Effect.sync(() => new SandboxAccess()),
      (access) => Effect.sync(() => access.close()),
    ).pipe(
      Effect.flatMap((access) =>
        readInventory(projects, executions, (env) => codingInfrastructure(env, access)),
      ),
    ),
  );
}
