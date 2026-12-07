import { DatabaseSync } from "node:sqlite";
import { realpath, rename, mkdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { Ax } from "../sandbox/ax.ts";
import type { RetainedActor } from "../sandbox/task.ts";
import type { Route } from "../sandbox/assignments.ts";
import type { Execution } from "../domain.ts";
import { Schema } from "effect";
import { ExecutionRecordSchema } from "../storage/contracts.ts";

import { workApplicationId, workSchemaVersion } from "../work/sqlite.ts";

const { values } = parseArgs({
  options: {
    home: { type: "string" },
    graph: { type: "string" },
    native: { type: "string" },
    apply: { type: "boolean" },
  },
});
if (!values.home || !values.graph || !values.native)
  throw Error("Supply --home, --graph and --native. Add --apply to reset the listed work.");
const home = await realpath(values.home);
const graph = await realpath(values.graph);
const native = await realpath(values.native);
const db = new DatabaseSync(graph, { readOnly: !values.apply });
const namespace = "plugin:00610062007200610063006f00640065:";
try {
  const version = Number(db.prepare("PRAGMA user_version").get()?.user_version);
  if (
    db.prepare("PRAGMA application_id").get()?.application_id !== workApplicationId ||
    version !== workSchemaVersion
  )
    throw Error("Select the Abra work graph for this installation.");
  if (db.prepare("SELECT home FROM work_controller WHERE id = 1").get()?.home !== home)
    throw Error("The selected graph is not owned by this installation home.");
  db.prepare("ATTACH DATABASE ? AS oc").run(native);
  const issues = new Set(
    db
      .prepare("SELECT id FROM issues")
      .all()
      .map((r) => String(r.id)),
  );
  const rows = db.prepare("SELECT key,value FROM oc.kv WHERE key GLOB ?").all(namespace + "*");
  const executions = new Map<string, Execution>();
  const keys = new Set<string>();
  const actors = new Map<string, { env: Route["environment"]; actor: RetainedActor }>();
  const objects = new Set<string>();
  const sessions = new Set<string>();
  const prompts = new Set<string>();
  for (const row of db.prepare("SELECT issue_id, record FROM execution_checkpoints").all()) {
    const e = Schema.decodeUnknownSync(ExecutionRecordSchema, { reportInput: false })(
      JSON.parse(String(row.record)),
    );
    if (
      e.issue_id !== row.issue_id ||
      !issues.has(e.issue_id) ||
      !/^abra-[0-9a-f-]{36}$/.test(e.execution_id)
    )
      throw Error("Execution identity differs from the work graph.");
    executions.set(e.execution_id, e);
    for (const id of [
      e.explore_session_id,
      e.apply_session_id,
      e.review_session_id,
      e.research_session_id,
      e.session_intent?.id,
    ])
      if (id) sessions.add(id);
    for (const id of [e.prompt_id, e.session_intent?.prompt]) if (id) prompts.add(id);
    if (e.object_directory) {
      const expected = join(home, ".abracode/objects", e.execution_id + ".git");
      if (e.object_directory !== expected)
        throw Error("Unexpected retained object repository path.");
      if (
        await stat(expected).catch((error: NodeJS.ErrnoException) =>
          error.code === "ENOENT" ? undefined : Promise.reject(error),
        )
      ) {
        if ((await realpath(expected)) !== expected)
          throw Error("Retained object repository is redirected.");
        objects.add(expected);
      }
    }
    const verifier = e.verifier_custody;
    if (verifier && verifier.state !== "retired") {
      if (!verifier.actor && verifier.state !== "prepared")
        throw Error(
          "Verifier provisioning is uncertain. Reconcile its original AX Task before resetting.",
        );
      if (verifier.actor && e.configuration_snapshot?.sandbox)
        actors.set(verifier.actor.uid, {
          env: e.configuration_snapshot.sandbox,
          actor: verifier.actor,
        });
    }
    const actor = e.sandbox_checks?.actor;
    if (actor && !e.sandbox_checks?.retired && e.configuration_snapshot?.sandbox)
      actors.set(actor.uid, { env: e.configuration_snapshot.sandbox, actor });
    for (const route of e.sandbox_actor
      ? [...e.sandbox_actor.earlier, e.sandbox_actor.current]
      : []) {
      if (
        route.assignment.execution_id !== e.execution_id ||
        route.assignment.issue_id !== e.issue_id
      )
        throw Error("Retained actor assignment differs from the work graph.");
      sessions.add(route.assignment.session_id);
      prompts.add(route.assignment.prompt_id);
      if (!route.retired)
        actors.set(route.assignment.actor_uid, {
          env: route.environment,
          actor: {
            name: route.name,
            uid: route.assignment.actor_uid,
            profile_uid: route.profile_uid,
            ax: route.ax,
          },
        });
    }
  }
  for (const row of rows) {
    const key = String(row.key).slice(namespace.length);
    const [prefix, id, leaf] = key.split("/");
    if (
      (prefix === "sandbox" && id === "diffs" && (executions.has(leaf) || sessions.has(leaf))) ||
      (prefix === "worker-tools" && sessions.has(id)) ||
      (prefix === "worker-context-status" && executions.has(id)) ||
      (["worker-context", "agent-preparation"].includes(prefix) && prompts.has(id))
    )
      keys.add(String(row.key));
  }
  console.log(
    JSON.stringify(
      {
        issues: [...issues],
        execution_ids: [...executions.keys()],
        actor_uids: [...actors.keys()],
        objects: [...objects],
        plugin_keys: keys.size,
      },
      null,
      2,
    ),
  );
  if (values.apply) {
    for (const { env, actor } of actors.values()) {
      const tasks = new Ax(env);
      try {
        await tasks.retire(actor);
      } finally {
        tasks.close();
      }
    }
    for (const directory of objects) {
      const parent = join(home, ".abracode/retired-objects");
      await mkdir(parent, { recursive: true, mode: 0o700 });
      if ((await realpath(parent)) !== resolve(parent))
        throw Error("Quarantine directory is redirected.");
      await rename(directory, join(parent, directory.slice(directory.lastIndexOf("/") + 1)));
    }
    db.exec("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
    try {
      const remove = db.prepare("DELETE FROM oc.kv WHERE key=?");
      for (const key of keys) remove.run(key);
      for (const table of [
        "batch_items",
        "work_batches",
        "github_links",
        "dependencies",
        "work_events",
        "execution_checkpoints",
        "issues",
      ])
        db.exec("DELETE FROM " + table);
      db.exec("UPDATE execution_clock SET revision = revision + 1 WHERE id = 1; COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
} finally {
  db.close();
}
