import { tryDomainValue } from "../effect.ts";
import { Ax } from "./ax.ts";
import type { SandboxAccess } from "./access.ts";
import { Effect, Schedule } from "effect";
import { Session } from "@opencode/schema/session";
import { SessionMessage } from "@opencode/schema/session-message";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { git, sourceBundle } from "@abracode/agents/git-transfer";
import { CrewError, type SetupExecution } from "../domain.ts";
import type { Records } from "../storage/store.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import { sandboxIO } from "./task.ts";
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
  access: SandboxAccess,
) {
  const env = e.configuration_snapshot?.sandbox,
    base = e.base_commit,
    root = e.object_directory;
  if (!env || !base || !root)
    return yield* new CrewError(
      "SANDBOX_UNAVAILABLE",
      "Configure the qualified AX Workspace before initializing this repository",
    );
  const s = yield* tryDomainValue(() => new Ax(env, access));
  let intent = e.setup_runtime ?? {
    session: Session.ID.create(),
    prompt: SessionMessage.ID.create(),
  };
  const save = (next: NonNullable<SetupExecution["setup_runtime"]>) =>
    records.saveSetupOwned({ ...e, setup_runtime: next }, ["setup_runtime"]);
  e = yield* save(intent);
  const actor =
    intent.actor ??
    (yield* sandboxIO((signal) =>
      s.provision(
        {
          kind: "project-setup",
          repository: e.repository_id,
          execution: e.execution_id,
        },
        {},
        "commands",
        undefined,
        { signal },
      ),
    ));
  intent = { ...intent, actor };
  e = yield* save(intent);
  const assignment = {
    role: "apply" as const,
    browser_layout: "external-v1" as const,
    actor_uid: actor.uid,
    session_id: intent.session,
    prompt_id: intent.prompt,
    issue_id: e.issue_id,
    execution_id: e.execution_id,
    generation: e.control_generation,
  };
  if (!intent.head) {
    yield* sandboxIO((signal) => s.resume(actor, { signal }));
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
    const offered = raw;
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
  yield* sandboxIO((signal) => s.retire(actor, { signal }));
  return e;
});
