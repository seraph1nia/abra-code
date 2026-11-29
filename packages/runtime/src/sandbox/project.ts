import { Effect, Schedule, Schema } from "effect";
import { Session } from "@opencode/schema/session";
import { SessionMessage } from "@opencode/schema/session-message";
import { Commit } from "@abracode/contracts/identities";
import { WorkerAssignment } from "@abracode/contracts/workflow/worker-report";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { git, sourceBundle } from "@abracode/agents/sandbox-git";
import { CrewError, type SetupExecution } from "../domain.ts";
import { decode } from "../decode.ts";
import type { Records } from "../storage/store.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import { Substrate, sandboxIO } from "./substrate.ts";
import { actorLocation } from "./workspace.ts";
import { importBundle } from "./adoption.ts";

const allowed = new Set([
  "openspec/config.yaml",
  "openspec/changes/archive/.gitkeep",
  "openspec/specs/.gitkeep",
]);
export const initializeProject = Effect.fn("Sandbox.initializeProject")(function* (
  records: Records,
  e: SetupExecution,
) {
  const env = e.configuration_snapshot?.sandbox,
    base = e.base_commit,
    root = e.object_directory;
  if (!env || !base || !root)
    return yield* new CrewError(
      "SANDBOX_UNAVAILABLE",
      "Configure the pinned Substrate template before initializing this repository",
    );
  const s = new Substrate(env);
  let intent = e.setup_runtime ?? {
    session: Session.ID.create(),
    prompt: SessionMessage.ID.create(),
  };
  const save = (next: NonNullable<SetupExecution["setup_runtime"]>) =>
    records.saveSetupOwned({ ...e, setup_runtime: next }, ["setup_runtime"]);
  e = yield* save(intent);
  const actor =
    intent.actor ??
    (yield* sandboxIO(() =>
      s.provision(
        {
          kind: "project-setup",
          repository: e.repository_id,
          execution: e.execution_id,
          template: env.template,
        },
        {},
        true,
      ),
    ));
  intent = { ...intent, actor };
  e = yield* save(intent);
  const assignment = {
    role: "apply" as const,
    actor_uid: actor.uid,
    session_id: intent.session,
    prompt_id: intent.prompt,
    issue_id: e.issue_id,
    execution_id: e.execution_id,
    generation: e.control_generation,
  };
  if (!intent.head) {
    yield* sandboxIO(() => s.resume(actor));
    yield* s
      .withClient(actor, (c) =>
        nativeDomain(c.rpc(workerChannel)).bind(assignment, { location: actorLocation }),
      )
      .pipe(Effect.retry({ times: 15, schedule: Schedule.spaced("500 millis") }));
    if (!intent.source_ready) {
      const data = yield* sandboxIO(() => sourceBundle(root, base));
      yield* s.withClient(actor, (c) =>
        nativeDomain(c.rpc(workerChannel)).source(
          { assignment, base, data },
          { location: actorLocation },
        ),
      );
      intent = { ...intent, source_ready: true };
      e = yield* save(intent);
    }
    yield* s.withClient(actor, (c) =>
      nativeDomain(c.rpc(workerChannel)).bind(assignment, { location: actorLocation }),
    );
    const raw = yield* s.withClient(actor, (c) =>
      nativeDomain(c.rpc(workerChannel)).initializeProject(
        { assignment, base },
        { location: actorLocation },
      ),
    );
    const offered = yield* decode(
      Schema.Struct({
        assignment: WorkerAssignment,
        head: Commit,
        base: Commit,
        data: Schema.String.check(Schema.isMaxLength(89478488)),
      }),
      raw,
      "Project initialization candidate",
    );
    if (offered.base !== base || canonicalJSON(assignment) !== canonicalJSON(offered.assignment))
      return yield* new CrewError(
        "SETUP_CONTENT",
        "Project setup response belongs to a different source or assignment",
      );
    yield* importBundle(root, base, offered);
    yield* sandboxIO(async () => {
      const changes = (
        await git(root, "diff", "--raw", "--no-renames", "-z", base, offered.head)
      ).split("\0");
      if (!changes.includes("openspec/config.yaml")) throw Error("Missing OpenSpec configuration");
      for (let i = 0; changes[i]; i += 2)
        if (!allowed.has(changes[i + 1]) || !/^:000000 100644 .* A$/.test(changes[i]))
          throw Error("Unexpected setup content");
      const ref = "refs/abra/setup";
      if ((await git(root, "for-each-ref", "--format=%(objectname)", ref)) !== offered.head)
        await git(root, "update-ref", ref, offered.head, "");
    });
    intent = { ...intent, head: offered.head };
    e = yield* save(intent);
  }
  yield* sandboxIO(() => s.retire(actor));
  return e;
});
