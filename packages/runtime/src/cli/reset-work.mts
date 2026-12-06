import { DatabaseSync } from "node:sqlite";
import { realpath, rename, mkdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { Ax } from "../sandbox/ax.ts";
import type { RetainedActor } from "../sandbox/task.ts";
import type { Route } from "../sandbox/assignments.ts";
import type { Execution } from "../domain.ts";
import { Effect, Schema } from "effect";
import { ExecutionRecordSchema, CampaignCommandReservation } from "../storage/contracts.ts";
import { CampaignCheckRepository } from "../work/campaign-check-repository.ts";
import { OperationId } from "@abracode/contracts/identities";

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
  if (
    db.prepare("PRAGMA application_id").get()?.application_id !== 0x41425241 ||
    ![1, 2].includes(Number(db.prepare("PRAGMA user_version").get()?.user_version))
  )
    throw Error("Select the Abra work graph for this installation.");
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
  const version = Number(db.prepare("PRAGMA user_version").get()?.user_version);
  const checkOperations = new Set<string>();
  if (version === 2) {
    const repository = new CampaignCheckRepository(db);
    for (const row of db.prepare("SELECT operation_id FROM campaign_checks").all()) {
      const check = await Effect.runPromise(
        repository.get(OperationId.make(String(row.operation_id))),
      );
      checkOperations.add(check.operation_id);
      const expected = join(home, ".abracode/campaigns", check.operation_id + ".git");
      if (
        check.custody.artifact_path !== expected ||
        (check.custody.composite && check.custody.composite.directory !== expected)
      )
        throw Error("Unexpected campaign artifact path.");
      if (
        await stat(expected).catch((error: NodeJS.ErrnoException) =>
          error.code === "ENOENT" ? undefined : Promise.reject(error),
        )
      ) {
        if ((await realpath(expected)) !== expected)
          throw Error("Campaign artifact is redirected.");
        objects.add(expected);
      }
      if (check.custody.state !== "retired") {
        if (!check.custody.actor && check.custody.state !== "prepared")
          throw Error(
            "Campaign provisioning is uncertain. Reconcile the original AX Task before resetting.",
          );
        if (check.custody.actor)
          actors.set(check.custody.actor.uid, {
            env: check.custody.environment,
            actor: check.custody.actor,
          });
      }
    }
  }
  const reservationRow = rows.find(
    (row) => String(row.key) === namespace + "campaign-check/reservation",
  );
  if (
    reservationRow &&
    Schema.is(Schema.Struct({ state: Schema.Literal("released") }))(
      JSON.parse(String(reservationRow.value)),
    )
  )
    keys.add(String(reservationRow.key));
  else if (reservationRow && JSON.parse(String(reservationRow.value)) !== null) {
    const reservation = Schema.decodeUnknownSync(CampaignCommandReservation)(
      JSON.parse(String(reservationRow.value)),
    );
    if (!checkOperations.has(reservation.operation_id))
      throw Error(
        "Command reservation has no owned campaign operation; preserve it for inspection.",
      );
    keys.add(String(reservationRow.key));
  }
  for (const row of rows) {
    const key = String(row.key).slice(namespace.length);
    if (!key.startsWith("execution/") || !issues.has(key.slice(10))) continue;
    const e = Schema.decodeUnknownSync(ExecutionRecordSchema, { reportInput: false })(
      JSON.parse(String(row.value)),
    );
    if (e.issue_id !== key.slice(10) || !/^abra-[0-9a-f-]{36}$/.test(e.execution_id))
      throw Error("Execution identity differs from the work graph.");
    executions.set(e.execution_id, e);
    keys.add(String(row.key));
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
      (prefix === "sandbox" &&
        ((id === "diffs" && (executions.has(leaf) || sessions.has(leaf))) ||
          (id === "transcripts" && sessions.has(leaf)))) ||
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
      if (version === 2) {
        db.exec("UPDATE campaign_stages SET accepted_operation_id=NULL");
        for (const table of [
          "campaign_members",
          "campaign_events",
          "campaign_checks",
          "campaign_stages",
          "campaigns",
        ])
          db.exec("DELETE FROM " + table);
      }
      for (const table of [
        "batch_items",
        "work_batches",
        "github_links",
        "dependencies",
        "work_events",
        "issues",
      ])
        db.exec("DELETE FROM " + table);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
} finally {
  db.close();
}
