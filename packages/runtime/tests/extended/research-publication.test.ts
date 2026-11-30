import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { repo } from "../fixtures.ts";
import { run } from "../effects.ts";
import { startNativeHarness } from "../e2e/native-harness.ts";
import { eventually } from "../e2e/native-timing.ts";
import { webGateway } from "../../src/web/protocol.ts";
import { portableRpc } from "../helpers/portable-rpc.ts";

const state = process.env.ABRA_SANDBOX_STATE;
const template = process.env.ABRA_WORKER_TEMPLATE;
test.skipIf(!state || !template)(
  "native research mailbox publishes immutable Markdown and reopens it after retirement and restart",
  { timeout: 360000 },
  async (t) => {
    const h = await startNativeHarness(t, { journey: "sandbox-research" });
    const path = await run(repo(h.root, "research-source"));
    await h.invoke("abra_project_onboard", {
      id: "research-source",
      action: "register",
      path,
      plan_approval: false,
      merge_approval: false,
      delivery: "branch",
      verification: [["node", "--version"]],
      coding_execution: {
        mode: "substrate",
        state_directory: state,
        template,
        api_port: Number(process.env.ABRA_API_PORT ?? 18443),
        router_port: Number(process.env.ABRA_ROUTER_PORT ?? 18444),
      },
    });
    const { issue } = await h.invoke("abra_work_create", {
      repository_id: "research-source",
      title: "Research the repository contract",
      description:
        "Read the repository's tracked instructions and explain one concrete fact about its contents. Do not modify repository files. Submit an immutable research report with cited base/path evidence using abra_research_report and the exact scoped acceptance criterion, then finish your turn.",
      workflow_policy: "research-only",
      scope: {
        goal: "Explain the tracked repository contents",
        acceptance: ["Explain one tracked repository fact"],
        constraints: ["Do not modify repository files"],
      },
      dispatch: { research: { model: { providerID: "abra-gateway", id: "abra-apply" } } },
      request_id: "native-research-publication",
    });
    await h.invoke("abra_work_start", { issue_id: issue.id });
    const e = await eventually(async () => {
      const { execution } = await h.invoke("abra_work_status", { issue_id: issue.id });
      if (["blocked", "failed", "recovery_required"].includes(execution.current_phase))
        throw Object.assign(
          Error(`${execution.current_phase}: ${execution.error_or_recovery_reason}`),
          { terminal: true },
        );
      return execution.current_phase === "completed" ? execution : undefined;
    }, 240000);
    const receipt = e.report_receipt;
    assert.ok(receipt && e.report_acceptance_met);
    assert.equal(receipt.execution_id, e.execution_id);
    assert.equal(receipt.session_id, e.research_session_id);
    assert.equal(receipt.base_commit, e.base_commit);
    assert.equal(receipt.scope_fingerprint, e.scope.fingerprint);
    assert.equal(e.retirement.actors, "confirmed");
    const content = await readFile(receipt.path, "utf8");
    assert.equal(Buffer.byteLength(content), receipt.bytes);
    assert.equal(createHash("sha256").update(content).digest("hex"), receipt.hash);
    assert.match(content, /Explain one tracked repository fact/);
    const history = await h.client.rpc(portableRpc(webGateway)).workerHistory(
      {
        session_id: h.supervisor.id,
        query: { issue_id: issue.id, session_id: e.research_session_id },
      },
      h.loc,
    );
    assert.equal(history.source, "retained");
    assert.ok(history.messages.length > 0);
    await h.restart();
    const reopened = (await h.invoke("abra_work_status", { issue_id: issue.id })).execution;
    assert.deepEqual(reopened.report_receipt, receipt);
    assert.equal(await readFile(receipt.path, "utf8"), content);
    h.engineeringEvidence.push({
      native_research_publication: true,
      issue_id: issue.id,
      execution_id: e.execution_id,
      actor_uid: e.sandbox_actor.current.assignment.actor_uid,
      session_id: e.research_session_id,
      prompt_id: e.prompt_id,
      receipt,
      retired: e.retirement.actors,
      reopened: true,
      history_source: history.source,
    });
    if (h.evidenceDirectory)
      await writeFile(
        join(h.evidenceDirectory, "research-publication.json"),
        JSON.stringify(
          {
            receipt,
            actor_uid: e.sandbox_actor.current.assignment.actor_uid,
            session_id: e.research_session_id,
            reopened: true,
            retired: e.retirement.actors,
            content,
          },
          null,
          2,
        ) + "\n",
      );
  },
);
