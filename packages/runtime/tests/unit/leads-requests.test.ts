import assert from "node:assert/strict";
import { test, type TestContext } from "vite-plus/test";
import { Effect, Scope } from "effect";
import * as Id from "@abracode/contracts/identities";
import { CrewError } from "../../src/domain.ts";
import { readLeads, leadAccounting } from "../../src/workflow/leads/contracts.ts";
import { createWorkflow } from "../../src/opencode/application.ts";
import { type Runtime } from "../../src/opencode/runtime.ts";
import { run } from "../effects.ts";
import { parent, leadID, repo, issue, declaration, prepare } from "../helpers/registered-lead.ts";
async function recoverableLead(t: TestContext, budget = 2) {
  const { f, lead } = await prepare();
  t.onTestFinished(() => run(f.close()));
  const project = (await run(f.records.project(repo)))!;
  await run(f.records.saveProject({ ...project, diagnostic_turns: budget }));
  const request = Id.RequestId.make("lead-required-response");
  await run(
    f.controller.leads.control(parent, {
      action: "message",
      id: leadID,
      revision: lead.revision,
      issue_id: issue,
      request_id: request,
      body: "Inspect the scoped evidence and reply",
    }),
  );
  const session: Runtime["session"] = f.runtime.session.bind(f.runtime);
  const completions = new Map<Id.MessageId, { id: Id.MessageId; at: number }>();
  f.runtime.session = (id: Id.SessionId, bound?: Id.MessageId) =>
    session(id).pipe(
      Effect.map((state) => {
        if (!bound || !state.outcome || !f.runtime.admissions.has(bound)) return state;
        if (!completions.has(bound))
          completions.set(bound, { id: Id.MessageId.make(`msg_idle_${bound}`), at: Date.now() });
        return {
          ...state,
          assignment: { id: bound, outcome: state.outcome, completion: completions.get(bound) },
        };
      }),
    );
  const idle = () =>
    Object.assign(f.runtime.sessions.get(lead.session_id)!, {
      busy: false,
      executing: false,
      outcome: "succeeded",
    });
  idle();
  const read = async () =>
    (await run(readLeads(f.records)))[0]!.requests.find((r) => r.request.request_id === request)!
      .request;
  return { f, lead, request, read, idle };
}

const followUp = (request_id: Id.RequestId, revision: number) => ({
  action: "follow_up" as const,
  id: leadID,
  revision,
  request_id,
  follow_up_id: Id.RequestId.make("explicit-follow-up"),
});

test("lead observes one incident and recovers one explicitly requested follow-up after restart", async (t) => {
  const { f, lead, request, read } = await recoverableLead(t);
  const prompts = f.runtime.prompts;
  for (let tick = 0; tick < 3; tick++) await run(f.controller.leads.scan());
  const incident = (await read()).response_escalation;
  assert.match(incident?.body ?? "", /Required reply is missing/);
  assert.equal((await read()).response_recovery, undefined);
  assert.equal(f.runtime.prompts, prompts);
  assert.equal((await run(leadAccounting(f.records))).turns(issue), 1);

  const nativePrompt = f.runtime.prompt.bind(f.runtime);
  let lost = true;
  f.runtime.prompt = (...args) =>
    nativePrompt(...args).pipe(
      Effect.andThen(() => {
        if (!lost) return Effect.void;
        lost = false;
        return Effect.fail(new CrewError("TRANSPORT", "Lost follow-up receipt"));
      }),
    );
  const input = followUp(request, lead.revision);
  await assert.rejects(run(f.controller.leads.control(parent, input)), /Lost follow-up receipt/);
  const retained = (await read()).response_recovery!;
  assert.equal(retained.status, "admission_uncertain");
  assert.equal(retained.follow_up_id, input.follow_up_id);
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
  await run(restarted.controller.leads.control(parent, input));
  await run(restarted.controller.leads.control(parent, input));
  assert.equal((await read()).response_recovery?.prompt_id, retained.prompt_id);
  assert.equal((await read()).response_recovery?.status, "admitted");
  assert.equal((await read()).response_escalation?.created_at, incident?.created_at);
  assert.equal(f.runtime.prompts, prompts + 1);
  assert.equal(await run(f.records.execution(issue)), undefined);
  await assert.rejects(
    run(
      restarted.controller.leads.control(parent, {
        ...input,
        follow_up_id: Id.RequestId.make("another-follow-up"),
      }),
    ),
    { code: "MESSAGE_REBIND" },
  );
});

test("a late lead reply settles the incident when it races explicit follow-up admission", async (t) => {
  const { f, lead, request, read } = await recoverableLead(t);
  await run(f.controller.leads.scan());
  const prompts = f.runtime.prompts;
  const observe = f.runtime.promptAdmission.bind(f.runtime);
  let observationStarted!: () => void;
  let continueAdmission!: () => void;
  const observed = new Promise<void>((resolve) => {
    observationStarted = resolve;
  });
  const held = new Promise<void>((resolve) => {
    continueAdmission = resolve;
  });
  const original = (await read()).prompt_id;
  f.runtime.promptAdmission = (...args) =>
    (args[1] === original
      ? Effect.promise(() => {
          observationStarted();
          return held;
        })
      : Effect.void
    ).pipe(Effect.andThen(() => observe(...args)));
  const input = followUp(request, lead.revision);
  const admission = run(f.controller.leads.control(parent, input));
  await observed;
  const reply = run(
    f.controller.leads.action(lead.session_id, {
      action: "reply",
      revision: lead.revision,
      request_id: request,
      body: "Scoped evidence retained",
    }),
  );
  continueAdmission();
  await Promise.all([admission, reply]);
  await run(f.controller.leads.control(parent, input));
  await run(f.controller.leads.scan());
  assert.equal((await read()).status, "answered");
  assert.equal(f.runtime.prompts, prompts + 1);
  await run(
    f.controller.leads.control(parent, {
      ...declaration,
      expected_revision: lead.revision,
      enabled: false,
    }),
  );
  assert.equal((await read()).reply?.body, "Scoped evidence retained");
});

test("lead scanning never turns an incident, uncertain queue or busy session into a prompt", async (t) => {
  for (const condition of ["manual", "budget", "queued", "busy"] as const) {
    const { f, read, lead, request } = await recoverableLead(t, condition === "budget" ? 1 : 2);
    if (condition === "manual") f.config.supervision_mode = "manual";
    if (condition === "queued") f.runtime.promptAdmission = () => Effect.succeed("queued" as const);
    if (condition === "busy")
      Object.assign(f.runtime.sessions.get(lead.session_id)!, { busy: true, executing: true });
    const wake = f.runtime.prompt.bind(f.runtime);
    f.runtime.prompt = (...args) =>
      args[2] === f.runtime.admissions.keys().next().value ? Effect.void : wake(...args);
    const prompts = f.runtime.prompts;
    for (let tick = 0; tick < 3; tick++) await run(f.controller.leads.scan());
    assert.equal((await read()).response_recovery, undefined);
    assert.equal(f.runtime.prompts, prompts);
    if (condition === "manual" || condition === "budget")
      assert.match((await read()).response_escalation?.body ?? "", /Required reply is missing/);
    else
      await assert.rejects(
        run(f.controller.leads.control(parent, followUp(request, lead.revision))),
        { code: "MESSAGE_RESPONSE_UNKNOWN" },
      );
  }
});

test("shared native request recovery preserves correlation, budget, duplicate reply and unresolved interrupted work", async (t) => {
  const { f, lead } = await prepare();
  t.onTestFinished(() => run(f.close()));
  const request = {
    action: "message" as const,
    id: leadID,
    revision: 1,
    issue_id: issue,
    request_id: Id.RequestId.make("lead-question"),
    body: "Investigate scoped state",
  };
  const prompt = f.runtime.prompt.bind(f.runtime);
  let once = true;
  f.runtime.prompt = (...args) =>
    prompt(...args).pipe(
      Effect.andThen(
        Effect.suspend(() => {
          if (once) {
            once = false;
            return Effect.fail(new CrewError("TRANSPORT", "lost admission"));
          }
          return Effect.void;
        }),
      ),
    );
  await assert.rejects(run(f.controller.leads.control(parent, request)), /lost admission/);
  const pending = (await run(readLeads(f.records)))[0]!.requests[0]!.request;
  assert.equal(pending.status, "admission_uncertain");
  assert.equal(f.runtime.prompts, 1);
  await run(f.controller.leads.control(parent, request));
  assert.equal(f.runtime.prompts, 1);
  await assert.rejects(
    run(f.controller.leads.control(parent, { ...request, body: "Changed" })),
    /rebound/,
  );
  await assert.rejects(
    run(
      f.controller.leads.action(parent, {
        action: "reply",
        revision: 1,
        request_id: request.request_id,
        body: "forged",
      }),
    ),
    /principal/,
  );
  const reply = {
    action: "reply" as const,
    revision: 1,
    request_id: request.request_id,
    body: "Evidence retained",
  };
  const first = await run(f.controller.leads.action(lead.session_id, reply));
  assert.deepEqual(await run(f.controller.leads.action(lead.session_id, reply)), first);
  await assert.rejects(
    run(f.controller.leads.action(lead.session_id, { ...reply, body: "rebound" })),
    /another answer/,
  );
  const session = f.runtime.sessions.get(lead.session_id)!;
  session.busy = false;
  session.executing = false;
  session.outcome = "interrupted";
  await run(f.controller.leads.scan());
  await assert.rejects(
    run(
      f.controller.leads.control(parent, {
        ...request,
        request_id: Id.RequestId.make("beyond-budget"),
      }),
    ),
    /budget/,
  );
  assert.equal(
    (await run(readLeads(f.records)))[0]!.requests[0]!.request.prompt_id,
    pending.prompt_id,
  );
});

test("uncertain absent lead admission holds shared attention capacity and is never blindly replayed", async (t) => {
  const { f, lead } = await prepare();
  t.onTestFinished(() => run(f.close()));
  const request = {
    action: "message" as const,
    id: leadID,
    revision: 1,
    issue_id: issue,
    request_id: Id.RequestId.make("uncertain-absent"),
    body: "Inspect retained source",
  };
  let attempts = 0;
  f.runtime.prompt = () => {
    attempts++;
    return Effect.fail(new CrewError("TRANSPORT", "unknown admission"));
  };
  await assert.rejects(run(f.controller.leads.control(parent, request)), /unknown admission/);
  await run(f.controller.leads.control(parent, request));
  assert.equal(attempts, 1);
  const otherID = Id.LeadId.make("second-lead");
  await run(f.controller.leads.control(parent, { ...declaration, id: otherID }));
  const otherIssue = Id.IssueId.make("second-source");
  f.seed.named(otherIssue, repo);
  await assert.rejects(
    run(
      f.controller.leads.control(parent, {
        ...request,
        id: otherID,
        issue_id: otherIssue,
        request_id: Id.RequestId.make("second-request"),
      }),
    ),
    /capacity/,
  );
  const current = (await run(readLeads(f.records))).find((r) => r.id === lead.id)!;
  assert.equal(current.active, true);
  assert.equal(current.requests[0]!.request.status, "admission_uncertain");
  await run(
    f.controller.leads.control(parent, { ...declaration, expected_revision: 1, enabled: false }),
  );
  const stopped = (await run(readLeads(f.records))).find((r) => r.id === lead.id)!;
  assert.equal(stopped.active, false);
  assert.equal(stopped.requests[0]!.request.status, "superseded");
});
