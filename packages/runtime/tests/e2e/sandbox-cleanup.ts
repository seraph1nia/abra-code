import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { Ax } from "../../src/sandbox/ax.ts";
import type { Route } from "../../src/sandbox/assignments.ts";
import type { Execution, SetupExecution } from "../../src/domain.ts";
import type { ActorIdentity } from "../../src/sandbox/task.ts";
import { existsSync } from "node:fs";
import { Effect } from "effect";
import { OperationId } from "@abracode/contracts/identities";
import { CampaignCheckRepository } from "../../src/work/campaign-check-repository.ts";
import { campaignTaskIdentity } from "../../src/work/campaign-check.ts";

/** Called after the disposable controller exits, including after a failed browser assertion. */
export async function retireFixtureActors(root: string) {
  const db = new DatabaseSync(join(root, "data/opencode/opencode.db"), { readOnly: true });
  try {
    const namespace = "plugin:00610062007200610063006f00640065:";
    const owned = new Map<
      string,
      {
        actor: ActorIdentity;
        environment: Route["environment"];
      }
    >();
    const read = (prefix: string) =>
      db.prepare("SELECT value FROM kv WHERE key GLOB ?").all(namespace + prefix + "/*");
    for (const row of read("execution")) {
      const e: Execution = JSON.parse(String(row.value));
      for (const route of e.sandbox_actor
        ? [...e.sandbox_actor.earlier, e.sandbox_actor.current]
        : []) {
        if (!route.retired)
          owned.set(route.assignment.actor_uid, {
            actor: {
              uid: route.assignment.actor_uid,
              name: route.name,
              profile_uid: route.profile_uid,
              ax: route.ax,
            },
            environment: route.environment,
          });
      }
      if (e.sandbox_checks?.actor && !e.sandbox_checks.retired && e.configuration_snapshot?.sandbox)
        owned.set(e.sandbox_checks.actor_uid, {
          actor: e.sandbox_checks.actor,
          environment: e.configuration_snapshot.sandbox,
        });
    }
    for (const row of read("setup")) {
      const e: SetupExecution = JSON.parse(String(row.value));
      const actor = e.setup_runtime?.actor,
        environment = e.configuration_snapshot?.sandbox;
      if (actor && environment) owned.set(actor.uid, { actor, environment });
    }
    const graphPath = join(root, "central/.abracode/work.sqlite");
    if (existsSync(graphPath)) {
      const graph = new DatabaseSync(graphPath, { readOnly: true });
      try {
        if ([2, 3].includes(Number(graph.prepare("PRAGMA user_version").get()?.user_version))) {
          const checks = new CampaignCheckRepository(graph);
          for (const row of graph.prepare("SELECT operation_id FROM campaign_checks").all()) {
            const check = await Effect.runPromise(
              checks.get(OperationId.make(String(row.operation_id))),
            );
            if (check.custody.state === "retired" || check.custody.state === "prepared") continue;
            let actor = check.custody.actor;
            if (!actor) {
              const tasks = new Ax(check.custody.environment);
              try {
                actor = await tasks.observeProvision(campaignTaskIdentity(check), {}, "commands");
              } catch (error) {
                if (
                  !(
                    error &&
                    typeof error === "object" &&
                    "code" in error &&
                    error.code === "AX_NOT_FOUND"
                  )
                )
                  throw error;
              } finally {
                tasks.close();
              }
            }
            if (actor) owned.set(actor.uid, { actor, environment: check.custody.environment });
          }
        }
      } finally {
        graph.close();
      }
    }
    for (const { environment, actor } of owned.values()) {
      const tasks = new Ax(environment);
      try {
        await tasks.retire(actor);
      } finally {
        tasks.close();
      }
    }
    return { retired_actor_uids: [...owned.keys()], cleanup_complete: true };
  } finally {
    db.close();
  }
}
