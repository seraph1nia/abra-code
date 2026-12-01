import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Effect, Schema } from "effect";
import { test, vi } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import { SandboxPreviews } from "../../src/sandbox/previews.ts";
import { codingInfrastructure } from "../../src/sandbox/ax.ts";
import { Substrate } from "../../src/sandbox/substrate.ts";
import type { Route } from "../../src/sandbox/assignments.ts";
import { ConfigurationSnapshotSchema } from "../../src/config/snapshot.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";

test("preview observations require a current writer and never wake or retarget unavailable work", async (t) => {
  const f = await retainedExecution();
  let stopping = false;
  const previews = new SandboxPreviews(
    f.records,
    () => stopping,
    (env) => codingInfrastructure(env),
  );
  t.onTestFinished(() => previews.close());
  const identity = vi.spyOn(Substrate.prototype, "assertRunning").mockResolvedValue();
  const connect = vi
    .spyOn(Substrate.prototype, "previewTunnel")
    .mockRejectedValue(new Error("No dev server"));
  const resume = vi
    .spyOn(Substrate.prototype, "resume")
    .mockRejectedValue(new Error("must not resume"));
  t.onTestFinished(() => {
    identity.mockRestore();
    connect.mockRestore();
    resume.mockRestore();
  });
  assert.equal(
    (await Effect.runPromise(previews.status(f.execution.issue_id))).state,
    "unconfigured",
  );
  assert.equal(identity.mock.calls.length, 0);
  const environment = {
    mode: "substrate" as const,
    state_directory: Id.AbsolutePath.make("/fixture"),
    template: "worker-" + "a".repeat(48),
    preview_port: 3000,
  };
  const route: Route = {
    environment,
    name: "fixture",
    template_uid: randomUUID(),
    assignment: {
      issue_id: Id.IssueId.make("configured"),
      execution_id: Id.ExecutionId.make("preview-execution"),
      generation: 0,
      actor_uid: randomUUID(),
      session_id: Id.SessionId.make("ses_preview"),
      prompt_id: Id.MessageId.make("msg_preview"),
      role: "apply",
    },
  };
  let execution = await Effect.runPromise(
    f.records.create({
      ...f.execution,
      issue_id: route.assignment.issue_id,
      execution_id: route.assignment.execution_id,
      configuration_snapshot: Schema.decodeSync(ConfigurationSnapshotSchema)({
        digest: "preview",
        supervisor: { providerID: "unused", id: "unused" },
        workers: {},
        sandbox: environment,
      }),
      sandbox_actor: { current: route, earlier: [] },
    }),
  );
  const missing = await Effect.runPromise(previews.status(execution.issue_id));
  assert.equal(missing.state, "unavailable");
  assert.match(missing.message, /server did not respond/);
  assert.equal(resume.mock.calls.length, 0);
  stopping = true;
  assert.equal((await Effect.runPromise(previews.status(execution.issue_id))).state, "inactive");
  stopping = false;
  for (const next of [
    { ...route, stopped: "paused" as const },
    { ...route, retired: true },
    { ...route, assignment: { ...route.assignment, role: "review" as const } },
    { ...route, assignment: { ...route.assignment, generation: 1 } },
  ]) {
    execution = await Effect.runPromise(
      f.records.commitOwned(execution, { sandbox_actor: { current: next, earlier: [route] } }),
    );
    assert.equal((await Effect.runPromise(previews.status(execution.issue_id))).state, "inactive");
  }
  assert.equal(connect.mock.calls.length, 1, "ineligible work must not establish another tunnel");
});
