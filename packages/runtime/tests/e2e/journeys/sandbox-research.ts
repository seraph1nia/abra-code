import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as Id from "@abracode/contracts/identities";
import { repo } from "../../fixtures.ts";
import { run } from "../../effects.ts";
import { eventually } from "../native-timing.ts";
import type { NativeHarness } from "../native-harness.ts";
import { browserProtocol, retainBrowserProof, retainedWorkerTools } from "./browser-proof.ts";

export async function sandboxResearchJourney(h: NativeHarness) {
  const path = await run(repo(h.root, "research-coherence"));
  await h.invoke("abra_project_onboard", {
    id: "research-coherence",
    action: "register",
    path,
    delivery: "branch",
    plan_approval: false,
    merge_approval: false,
    verification: [["node", "--version"]],
    coding_execution: {
      mode: "substrate",
      state_directory: process.env.ABRA_SANDBOX_STATE,
      template: process.env.ABRA_WORKER_TEMPLATE,
      api_port: Number(process.env.ABRA_API_PORT ?? 18443),
      router_port: Number(process.env.ABRA_ROUTER_PORT ?? 18444),
    },
  });
  const { issue } = await h.invoke("abra_work_create", {
    repository_id: "research-coherence",
    title: "Native semantic refusal recovery",
    description:
      "This disposable acceptance intentionally tests report correction. First call abra_research_report with acceptance criterion 'Intentional mismatch', report_id 'research-refusal', empty findings/limitations, a short conclusion and your current generation. Expect REPORT_ACCEPTANCE. Then perform the browser protocol below, and submit a corrected research report under a new native tool call using the exact scoped criterion. Do not modify repository source. " +
      browserProtocol,
    workflow_policy: "research-only",
    scope: {
      goal: "Explain the repository",
      acceptance: ["Explain the repository"],
      constraints: ["Preserve repository source"],
    },
    dispatch: { research: { model: { providerID: "abra-gateway", id: "abra-apply" } } },
    request_id: "native-report-refusal",
  });
  await h.invoke("abra_work_start", { issue_id: issue.id });
  const e = await eventually(async () => {
    const work = await h.observeWork(issue.id);
    if (work.phase === "completed")
      return (await h.invoke("abra_work_status", { issue_id: issue.id })).execution;
    if (["failed", "blocked", "recovery_required"].includes(work.phase ?? "")) {
      const status = (await h.invoke("abra_work_status", { issue_id: issue.id })).execution;
      throw Object.assign(Error(status.error_or_recovery_reason ?? work.phase), { terminal: true });
    }
  }, 300000);
  assert.ok(e.report_receipt);
  const tools = await retainedWorkerTools(h, Id.IssueId.make(issue.id), e.research_session_id);
  const refusal = tools.find(
    (t) =>
      t.name === "abra_research_report" &&
      t.status === "error" &&
      t.result?.includes("every scoped acceptance criterion"),
  );
  assert.ok(refusal, "The actual native worker observed the semantic refusal");
  assert.ok(
    tools.some((t) => t.name === "abra_research_report" && t.status === "completed"),
    "The worker corrected the next report call",
  );
  const browser = await retainBrowserProof(
    h,
    Id.IssueId.make(issue.id),
    e.research_session_id,
    "research",
    e.worker_evidence ?? [],
  );
  assert.match(await readFile(e.report_receipt.path, "utf8"), /Explain the repository/);
  h.engineeringEvidence.push({
    issue: issue.id,
    report: e.report_receipt,
    rejected_call: refusal.id,
    browser,
    cleanup: e.retirement,
    template: process.env.ABRA_WORKER_TEMPLATE,
  });
}
