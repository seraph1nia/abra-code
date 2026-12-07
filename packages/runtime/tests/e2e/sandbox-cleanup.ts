import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Ax } from "../../src/sandbox/ax.ts";
import type { Route } from "../../src/sandbox/assignments.ts";
import type { Execution, SetupExecution } from "../../src/domain.ts";
import type { ActorIdentity } from "../../src/sandbox/task.ts";

/** Called after the disposable controller exits, including after a failed browser assertion. */
export async function retireFixtureActors(root: string) {
  const nativePath = join(root, "data/opencode/opencode.db");
  const workPath = join(root, "central/.abracode/work.sqlite");
  const db = existsSync(nativePath) ? new DatabaseSync(nativePath, { readOnly: true }) : undefined;
  const work = existsSync(workPath) ? new DatabaseSync(workPath, { readOnly: true }) : undefined;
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
      db?.prepare("SELECT value FROM kv WHERE key GLOB ?").all(namespace + prefix + "/*") ?? [];
    for (const row of work?.prepare("SELECT record FROM execution_checkpoints").all() ?? []) {
      const e: Execution = JSON.parse(String(row.record));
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
    db?.close();
    work?.close();
  }
}
