import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "vite-plus/test";
import { Effect, Schema } from "effect";
import {
  workerChannel,
  SpecCheckpointRequest,
  SubmittedCandidate,
} from "@abracode/contracts/workflow/worker-channel";
import * as Id from "@abracode/contracts/identities";
import { FakeSpec } from "../helpers/fixture-spec.ts";

test("canonical checkpoint wire keeps initialize validation optional and submissions untagged", async () => {
  const spec = new FakeSpec();
  const workspace = {
    directory: Id.AbsolutePath.make("/fixture"),
    openspec_change: Id.ChangeName.make("test"),
  };
  const initialized = await Effect.runPromise(
    Effect.all({
      binding: spec.bind(workspace),
      status: spec.status(workspace),
      apply: spec.apply(),
    }),
  );
  const output = Schema.decodeUnknownSync(workerChannel.methods.specCheckpoint.output);
  const result = output(initialized);
  assert.ok("binding" in result);
  assert.equal("validation" in result, false);
  assert.equal("kind" in result, false);
  const assignment = {
    role: "apply" as const,
    browser_layout: "external-v1" as const,
    issue_id: Id.IssueId.make("one"),
    execution_id: Id.ExecutionId.make("execution"),
    generation: 0,
    actor_uid: randomUUID(),
    session_id: Id.SessionId.make("ses_worker"),
    prompt_id: Id.MessageId.make("msg_worker"),
  };
  const base = Id.Commit.make("a".repeat(40));
  const request = Schema.decodeSync(SpecCheckpointRequest)({
    assignment,
    base,
    action: "initialize",
  });
  assert.equal(request.assignment.role, "apply");
  assert.throws(() =>
    Schema.decodeUnknownSync(SpecCheckpointRequest)({
      ...request,
      assignment: { ...assignment, role: undefined },
    }),
  );
  const submitted = {
    assignment,
    base,
    head: Id.Commit.make("b".repeat(40)),
    data: "YQ==",
    spec: initialized,
    implementation: Id.Commit.make("b".repeat(40)),
    archive: Id.RelativePath.make("openspec/changes/archive/2026-11-29-test"),
  };
  assert.deepEqual(output(submitted), submitted);
  assert.throws(() => Schema.decodeUnknownSync(SubmittedCandidate)(initialized));
  assert.throws(() => Schema.decodeUnknownSync(SubmittedCandidate)({ ...submitted, spec: null }));
});
