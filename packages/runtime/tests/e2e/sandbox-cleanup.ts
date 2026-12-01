import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { Ax } from "../../src/sandbox/ax.ts";
import type { Route } from "../../src/sandbox/assignments.ts";
import type { Execution, SetupExecution } from "../../src/domain.ts";
import type { AxCustody } from "../../src/storage/contracts.ts";

/** Called after the disposable controller exits, including after a failed browser assertion. */
export async function retireFixtureActors(root: string) {
  const db = new DatabaseSync(join(root, "data/opencode/opencode.db"), { readOnly: true });
  try {
    const namespace = "plugin:00610062007200610063006f00640065:";
    const owned = new Map<
      string,
      {
        actor: {
          uid: string;
          name: string;
          profile_uid?: string;
          template_uid?: string;
          ax?: typeof AxCustody.Type;
        };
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
              template_uid: route.template_uid,
              profile_uid: route.profile_uid,
              ...(route.ax && { ax: route.ax }),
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
  } finally {
    db.close();
  }
}
