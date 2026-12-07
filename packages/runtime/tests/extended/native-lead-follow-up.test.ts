import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { startNativeHarness } from "../e2e/native-harness.ts";
import { eventually } from "../e2e/native-timing.ts";

test(
  "the native lead incident survives restart and a duplicate explicit follow-up creates one turn",
  { timeout: 90000 },
  async (t) => {
    const h = await startNativeHarness(t, { journey: "lead-explicit-follow-up" });
    await h.invoke("abra_project_onboard", {
      id: "lead-follow-up",
      action: "register",
      path: h.projects[0],
      delivery: "branch",
      diagnostic_turns: 2,
      plan_approval: false,
      merge_approval: false,
      verification: [["node", "--version"]],
    });
    const { issue } = await h.invoke("abra_work_create", {
      repository_id: "lead-follow-up",
      title: "Check one source behavior",
      description: "Inspect one read-only question",
      workflow_policy: "research-only",
      scope: {
        goal: "Inspect the source",
        acceptance: ["Identify the source behavior"],
        constraints: [],
      },
      request_id: "lead-follow-up-issue",
    });
    const created = await h.invoke("abra_lead_control", {
      action: "register",
      id: "lead-follow-up",
      expected_revision: 0,
      repositories: ["lead-follow-up"],
      model: { providerID: "fixture", id: "gpt-specialist" },
      enabled: true,
    });
    const request_id = "native-lead-recovery-answer";
    const revision = created.revision;
    await h.invoke("abra_lead_control", {
      action: "message",
      id: created.id,
      revision,
      request_id,
      issue_id: issue.id,
      body: "Inspect the current scoped evidence",
    });
    const read = async () => {
      const leads = await h.invoke("abra_lead_control", { action: "status", id: created.id });
      return leads[0].requests[0].request;
    };
    const pending = await eventually(async () => {
      const request = await read();
      return request.response_escalation?.body.includes("Required reply is missing")
        ? request
        : undefined;
    }, 15000);
    assert.equal(pending.response_recovery, undefined);
    await h.restart();
    assert.equal(
      (await read()).response_escalation.created_at,
      pending.response_escalation.created_at,
    );
    const input = {
      action: "follow_up",
      id: created.id,
      revision,
      request_id,
      follow_up_id: "native-explicit-follow-up",
    };
    await h.invoke("abra_lead_control", input);
    await h.invoke("abra_lead_control", input);
    const answered = await eventually(async () => {
      const request = await read();
      return request.status === "answered" ? request : undefined;
    }, 15000);
    assert.match(answered.reply.body, /recovery answer retained/i);
    const context = await h.client.session.context({ sessionID: created.session_id });
    assert.equal(context.filter((m) => m.type === "user" && m.id === pending.prompt_id).length, 1);
    assert.equal(
      context.filter((m) => m.type === "user" && m.id === answered.response_recovery.prompt_id)
        .length,
      1,
    );
    h.engineeringEvidence.push({
      explicit_lead_follow_up: {
        original: pending.prompt_id,
        follow_up: answered.response_recovery.prompt_id,
        incident_created: pending.response_escalation.created_at,
        answered: true,
      },
    });
  },
);
