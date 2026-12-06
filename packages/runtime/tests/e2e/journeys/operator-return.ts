import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { NativeHarness } from "../native-harness.ts";
import { eventually } from "../native-timing.ts";
import { answerCheckpoint } from "./approval-browser.ts";
import { nativeEnvironment } from "../../helpers/native-environment.ts";
import { run } from "../../effects.ts";
import { repo } from "../../fixtures.ts";

export async function verifyReturnAtMerge(h: NativeHarness, primary: string, form: string) {
  // A second repository can finish independently while the parser PR remains open.
  const path = await run(repo(h.root, "return-research"));
  await h.invoke("abra_project_onboard", {
    id: "return-research",
    action: "register",
    path,
    coding_execution: nativeEnvironment(),
    plan_approval: false,
    merge_approval: false,
    delivery: "branch",
  });
  const { issue } = await h.invoke("abra_work_create", {
    repository_id: "return-research",
    title: "Describe the fixture",
    description: "Inspect the repository and submit a research report describing its files.",
    workflow_policy: "research-only",
    scope: {
      goal: "Describe the fixture",
      acceptance: ["Identify the source behavior"],
      constraints: ["Preserve repository source"],
    },
    dispatch: { research: { model: { providerID: "abra-gateway", id: "abra-apply" } } },
    request_id: "return-research",
  });
  await h.invoke("abra_work_start", { issue_id: issue.id });
  await eventually(async () => {
    const work = await h.observeWork(issue.id);
    if (["blocked", "failed", "recovery_required"].includes(work.phase ?? ""))
      throw Object.assign(Error("Research reached " + work.phase), { terminal: true });
    return work.phase === "completed" || undefined;
  }, 300000);
  await h.restart(100);
  await answerCheckpoint(h, form, "approve", "return-merge", async (origin, browser) => {
    await browser("open", origin);
    await browser("find", "role", "button", "click", "--name", "Return", "--exact");
    await browser("wait", "--text", "Prepare return briefing in Chat");
    const briefing = await h.invoke("abra_work_briefing", { absence_id: 1 });
    const result = briefing.outcomes.entries.find(
      (r: { issue_id: string }) => r.issue_id === issue.id,
    );
    assert.ok(result?.report && result.target.section === "reports");
    assert.ok(
      briefing.decisions.entries.some(
        (d: { issue_id: string; form_id?: string }) => d.issue_id === primary && d.form_id === form,
      ),
    );
    assert.equal((await h.observeWork(primary)).phase, "awaiting_merge");
    h.engineeringEvidence.push({
      return_interval: briefing.absence,
      completed_research: result,
      retained_decision: form,
    });
    await browser(
      "find",
      "role",
      "button",
      "click",
      "--name",
      "Prepare return briefing in Chat",
      "--exact",
    );
    await browser("wait", '[aria-label="Send message"]:enabled');
    await browser("find", "role", "button", "click", "--name", "Send message", "--exact");
    await browser(
      "wait",
      "--fn",
      "[...document.querySelectorAll('.native-tool-observation summary')].some(s=>s.textContent.startsWith('Briefing sources'))",
    ).catch(async (error) => {
      if (h.evidenceDirectory)
        await writeFile(
          join(h.evidenceDirectory, "return-transcript.txt"),
          (await browser("snapshot")).stdout,
        );
      throw error;
    });
    await browser("find", "text", "Briefing sources", "click");
    // Capture the exact decision link while the briefing is open. Inspecting its
    // sibling report can remount the transcript or close its disclosure.
    const link = '.native-tool-observation details[open] a[href*="' + form + '"]';
    await browser("wait", link);
    const href = (await browser("get", "attr", link, "href")).stdout.trim();
    const decisionURL = new URL(href, origin);
    assert.equal(decisionURL.origin, new URL(origin).origin);
    assert.equal(decisionURL.searchParams.get("issue"), primary);
    const decision = JSON.parse(decisionURL.searchParams.get("decision")!);
    assert.equal(decision.id, form);
    assert.ok(decision.binding);
    await browser(
      "find",
      "role",
      "button",
      "click",
      "--name",
      "Describe the fixture · Research report",
      "--exact",
    );
    await browser(
      "wait",
      "--fn",
      "new URL(location.href).searchParams.get('issue') === " + JSON.stringify(issue.id),
    );
    await browser("open", decisionURL.href);
  });
}
