#!/usr/bin/env node
import { readFile, writeFile, mkdir, rmdir } from "node:fs/promises";
import { dirname, join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout } from "node:timers/promises";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const lock = join(root, "lock");
for (;;) {
  try {
    await mkdir(lock);
    break;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    await setTimeout(10);
  }
}
const file = join(root, "server.json");
const state = JSON.parse(await readFile(file, "utf8"));
const args = process.argv.slice(2);
const native = basename(process.argv[1]) === "kubectl-ate";
const command = args.slice(
  native ? args.findIndex((a) => ["get", "create", "delete"].includes(a)) : args.indexOf("-a") + 2,
);
const [action, kind, name] = command;
let output, failure;
try {
  if (!native && state.error_code) {
    process.stderr.write("code = " + state.error_code + " fixture-private-detail");
    process.exitCode = 1;
  } else if (native) {
    if (action === "create" && kind === "actor-template") {
      const chunks = [];
      for await (const chunk of process.stdin) chunks.push(chunk);
      state.credentials = JSON.parse(Buffer.concat(chunks).toString());
      state.credentials.metadata.uid = "00000000-0000-4000-8000-000000000008";
      state.credentials_created = (state.credentials_created ?? 0) + 1;
    } else if (action === "delete" && kind === "actor-template") {
      if (state.credentials?.metadata.name !== name)
        throw Error("Refused shared template deletion");
      delete state.credentials;
      state.credentials_deleted = (state.credentials_deleted ?? 0) + 1;
    } else if (kind === "actor-templates")
      output = {
        actorTemplates: [
          { metadata: { name: state.template_name, uid: state.template.metadata.uid } },
          ...(state.credentials ? [state.credentials] : []),
        ],
      };
    else if (kind === "actor-template")
      output = name === state.template_name ? state.template : state.credentials;
    else if (kind === "actors") output = { actors: state.actor ? [state.actor] : [] };
    else if (kind === "actor" && state.actor) output = state.actor;
    else throw Error("Missing fixture actor");
  } else if (action === "apply") {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    const requested = JSON.parse(Buffer.concat(chunks).toString());
    state.applies++;
    if (!state.actor) {
      state.creates++;
      state.actor = {
        metadata: { name: requested.metadata.name, uid: state.actor_uid },
        actorTemplate: { name: requested.spec.profile.ateTemplate.name, atespace: "abra" },
        status: { state: "ACTOR_STATE_SUSPENDED" },
      };
    }
    if (!state.orphan)
      state.task ??= {
        ...requested,
        metadata: { ...requested.metadata, uid: state.task_uid },
        spec: { ...requested.spec, sessionId: state.task_uid },
        status: {
          actor: requested.metadata.name,
          actorUid: state.actor_uid,
          state: "TASK_STATE_SUSPENDED",
          conditions: [{ type: "Ready", status: "True" }],
          ateTemplate: { name: requested.spec.profile.ateTemplate.name, atespace: "abra" },
        },
      };
    if (state.lost_create_reply || state.orphan) failure = "code = Unavailable";
    state.lost_create_reply = false;
  } else if (action === "get") {
    if (kind === "tasks") {
      output =
        "NAME ATESPACE STATE ACTOR AGE\n" +
        (state.task
          ? state.task.metadata.name +
            " abra " +
            state.task.status.state.replace("TASK_STATE_", "").toLowerCase() +
            " " +
            (state.task.status.actor || "<none>") +
            " 1s\n"
          : "");
    } else if (kind === "task") {
      if (!state.task || state.task.metadata.name !== name) failure = "code = NotFound";
      else output = state.task;
    } else output = state[kind];
  } else if (action === "resume" || action === "suspend") {
    state.mutations++;
    state.task.status.state = action === "resume" ? "TASK_STATE_RUNNING" : "TASK_STATE_SUSPENDED";
    state.actor.status.state =
      action === "resume" ? "ACTOR_STATE_RUNNING" : "ACTOR_STATE_SUSPENDED";
  } else if (action === "delete") {
    state.mutations++;
    delete state.task;
    delete state.actor;
    if (state.lost_delete_reply) failure = "code = Unavailable";
  } else throw Error("Unsupported fixture command");
  await writeFile(file, JSON.stringify(state));
} finally {
  await rmdir(lock);
}
if (failure) {
  process.stderr.write(failure);
  process.exitCode = 1;
} else if (output !== undefined)
  process.stdout.write(typeof output === "string" ? output : JSON.stringify(output));
