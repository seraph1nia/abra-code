import assert from "node:assert/strict";
import { Effect } from "effect";
import { test } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import { ExecutionTransitions } from "../../src/workflow/transitions.ts";
import { CrewError } from "../../src/errors.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { axFixtureEnvironment, axFixtureTask } from "../helpers/ax-fixture.ts";
import { run } from "../effects.ts";
test("external suspension becomes an explicit same-prompt pause without replacement or approval reset", async () => {
  const session = Id.SessionId.make("ses_native"),
    prompt = Id.MessageId.make("msg_native");
  const f = await retainedExecution({
    current_phase: "applying",
    object_directory: Id.AbsolutePath.make("/fixture/objects"),
    base_commit: Id.Commit.make("a".repeat(40)),
    target_branch: Id.BranchName.make("main"),
    plan_fingerprint: Id.Fingerprint.make("b".repeat(64)),
    active_role: "apply",
    apply_session_id: session,
    prompt_id: prompt,
    approval_receipts: [
      {
        kind: "plan",
        fingerprint: Id.Fingerprint.make("b".repeat(64)),
        form_id: Id.FormId.make("frm_native_plan"),
        session_id: session,
        authorized_at: Id.timestampAt(1),
      },
    ],
  });
  const actor = axFixtureTask();
  const e = await run(
    f.records.commitOwned(f.execution, {
      sandbox_actor: {
        earlier: [],
        current: {
          environment: axFixtureEnvironment,
          ...actor,
          assignment: {
            browser_layout: "external-v1" as const,
            role: "apply",
            issue_id: f.execution.issue_id,
            execution_id: f.execution.execution_id,
            generation: 0,
            actor_uid: actor.uid,
            session_id: session,
            prompt_id: prompt,
          },
        },
      },
    }),
  );
  let stops = 0;
  const transitions = new ExecutionTransitions(
    f.records,
    {} as never,
    {} as never,
    f.records.coordination,
    {} as never,
    {} as never,
    {
      confirmStopped: () =>
        Effect.sync(() => {
          stops++;
          return {};
        }),
    } as never,
  );
  const paused = await run(
    transitions.fail(
      e,
      new CrewError("AX_TASK_SUSPENDED", "Administrator suspended original Task"),
    ),
  );
  assert.equal(stops, 1);
  assert.equal(paused.current_phase, "interrupted");
  assert.equal(paused.resume_phase, "applying");
  assert.equal(paused.stop_status, "confirmed");
  assert.equal(paused.paused_session_id, session);
  assert.equal(paused.prompt_id, prompt);
  assert.equal(paused.control_generation, e.control_generation);
  assert.deepEqual(paused.approval_receipts, e.approval_receipts);
  assert.deepEqual(paused.sandbox_actor, e.sandbox_actor);
});
