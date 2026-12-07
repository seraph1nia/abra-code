import assert from "node:assert/strict";
import { Effect, Scope } from "effect";
import { test } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import { messageRequests } from "@abracode/contracts/workflow/message-contracts";
import { Agents } from "@abracode/agents";
import { createConfiguredExecution } from "../../src/workflow/execution.ts";
import { axFixtureEnvironment } from "../helpers/ax-fixture.ts";
import { createWorkflow } from "../../src/opencode/application.ts";
import type { Runtime } from "../../src/opencode/runtime.ts";
import { fixture, sqliteFixture } from "../fixtures.ts";
import { run } from "../effects.ts";

for (const [storage, setup] of [
  ["fixture", fixture],
  ["SQLite", sqliteFixture],
] as const) {
  test(`required worker replies retain one actionable incident and one authorized follow-up using ${storage}`, async (t) => {
    const f = await run(setup);
    t.onTestFinished(() => run(f.close()));
    const issue_id = Id.IssueId.make("required-response");
    const sender = Id.SessionId.make("ses_supervisor");
    const issue = f.seed.named(issue_id);
    const project = (await run(f.records.project(issue.repository_id)))!;
    const role = "explore" as const;
    const session = Id.SessionId.make("ses_response");
    const prompt = Id.MessageId.make("msg_assignment");
    const draft = await run(
      createConfiguredExecution(
        { ...project, coding_execution: axFixtureEnvironment },
        {
          issue_id,
          repository_id: project.id,
          current_phase: "claiming",
          execution_id: Id.ExecutionId.make("required-response-owner"),
          branch: Id.BranchName.make("work/required-response"),
          openspec_change: Id.ChangeName.make("required-response"),
          workflow_policy: "full-openspec",
          supervisor_session_id: sender,
        },
        f.config,
      ).pipe(Effect.provideService(Agents, f.catalog)),
    );
    const reserved = await run(f.records.create(draft));
    const claimed = await run(
      f.records.commitOwned(reserved, { current_phase: "provisioning" }, "claim"),
    );
    const execution = await run(
      f.records.commitOwned(claimed, {
        current_phase: "exploring",
        active_role: role,
        explore_session_id: session,
        prompt_id: prompt,
        object_directory: project.path,
        base_commit: await run(f.git.head(project.path)),
        target_branch: Id.BranchName.make("main"),
      }),
    );
    f.runtime.sessions.set(session, {
      id: session,
      directory: Id.AbsolutePath.make("/workspace"),
      busy: true,
    });
    f.runtime.admissions.add(prompt);
    const request_id = Id.RequestId.make("request-response");
    const input = {
      issue_id,
      request_id,
      role,
      body: "Which behavior is covered?",
      kind: "question" as const,
      response: "answer" as const,
    };
    const request = await run(f.controller.execution.workMessage(input, sender));
    const read = () => run(f.records.execution(issue_id)).then((record) => record!);
    const rec = async () =>
      messageRequests((await read()).messages).find((m) => m.request_id === request_id)!;
    const markIdle = () => {
      Object.assign(f.runtime.sessions.get(session)!, {
        busy: false,
        executing: false,
        outcome: "succeeded",
      });
    };
    const observe: Runtime["session"] = f.runtime.session.bind(f.runtime);
    f.runtime.session = (id: Id.SessionId, bound?: Id.MessageId) =>
      observe(id, bound).pipe(
        Effect.map((state) =>
          id === session && !state.busy && bound === request.prompt_id
            ? {
                ...state,
                assignment: {
                  id: bound,
                  outcome: "succeeded" as const,
                  completion: { id: Id.MessageId.make("msg_response_idle"), at: 1 },
                },
              }
            : state,
        ),
      );
    markIdle();
    const before = f.runtime.prompts;
    for (let turn = 0; turn < 3; turn++) await run(f.controller.execution.reconcile(issue_id));
    const incidents = (await read()).attention?.filter((item) => item.code === "message_pending");
    assert.equal(incidents?.length, 1);
    assert.match(incidents![0]!.evidence, /Required reply is missing/);
    assert.equal(f.runtime.prompts, before);

    const restarted = await run(
      createWorkflow(
        f.catalog,
        f.config,
        f.records,
        f.work,
        f.spec,
        f.git,
        f.runtime,
        f.delivery,
        f.locks,
      ).pipe(Scope.provide(f.scope)),
    );
    const followUp = { issue_id, request_id, follow_up_id: Id.RequestId.make("follow-up") };
    await assert.rejects(
      run(restarted.controller.execution.workMessageFollowUp(followUp, session)),
      { code: "ABRA_REQUIRED" },
    );
    const admitted = await run(
      restarted.controller.execution.workMessageFollowUp(followUp, sender),
    );
    assert.equal(admitted.response_recovery?.status, "admitted");
    const duplicate = await run(
      restarted.controller.execution.workMessageFollowUp(followUp, sender),
    );
    assert.equal(duplicate.response_recovery?.prompt_id, admitted.response_recovery?.prompt_id);
    assert.equal(f.runtime.prompts, before + 1);
    const reply = {
      action: "answer" as const,
      request_id,
      generation: execution.control_generation,
      body: "The original request is resolved.",
    };
    await run(restarted.controller.communication.reply(session, reply));
    await run(restarted.controller.communication.reply(session, reply));
    assert.equal((await rec()).status, "answered");
    assert.equal((await rec()).reply?.body, reply.body);
    assert.equal(
      (await read()).attention?.filter((item) => item.code === "message_pending").length,
      1,
    );
  });
}
