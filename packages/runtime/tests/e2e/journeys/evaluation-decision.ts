import { registerEvaluationProjects } from "./evaluation-projects.ts";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { NativeHarness } from "../native-harness.ts";
import { eventually } from "../native-timing.ts";
import { repo } from "../../helpers/fixture-repository.ts";
import { run } from "../../effects.ts";
import { nativeEnvironment } from "../../helpers/native-environment.ts";

/** E2: an actual Explore asks the unanswered human compatibility question. No answer is inferred. */
export async function nativeDecisionCase(h: NativeHarness) {
  const path = await run(repo(h.home, "decision-source"));
  await registerEvaluationProjects(h, [
    {
      id: "decision-source",
      path,
      target_branch: "main",
      coding_execution: nativeEnvironment(),
      delivery: "branch",
      verification: [["node", "--version"]],
    },
  ]);
  const issue = (
    await h.invoke("abra_work_create", {
      repository_id: "decision-source",
      request_id: "corpus-E2-unanswered-policy",
      title: "Plan the userId migration",
      description:
        "mission-fixture-decision:E2. Determine how clients move from userId to accountId. The duration of legacy compatibility is unspecified and requires a user decision. Ask that question and wait; do not infer policy or implementation authority.",
      workflow_policy: "full-openspec",
      dispatch: { explore: { model: { providerID: "fixture", id: "native" } } },
    })
  ).issue.id;
  await h.invoke("abra_work_start", { issue_id: issue });
  const decision = await eventually(async () => {
    const e = (await h.invoke("abra_work_status", { issue_id: issue })).execution;
    return e.decisions?.find((d: any) => d.key === "compatibility-policy" && d.status === "open");
  }, 90000);
  assert.equal(decision.owner, "user");
  await assert.rejects(
    h.invoke("abra_work_decision", {
      issue_id: issue,
      key: decision.key,
      generation: decision.generation,
      action: "answer",
      answer: "Assume one week",
    }),
  );
  const collect = () =>
    h.invoke("abra_work_decision", {
      issue_id: issue,
      key: decision.key,
      generation: decision.generation,
      action: "collect",
    });
  const form = await collect();
  await h.restart(5000);
  await collect();
  const e = (await h.invoke("abra_work_status", { issue_id: issue })).execution;
  const retained = e.decisions.find((d: any) => d.key === decision.key);
  assert.equal(retained.status, "open");
  assert.equal(e.apply_session_id, undefined);
  assert.equal(
    e.approval_receipts.some((a: any) => a.authorized_at),
    false,
  );
  assert.ok(retained.form_id);
  const nativeForm = await h.client.session.form.get({
    sessionID: h.supervisor.id,
    formID: retained.form_id,
  });
  assert.notEqual(nativeForm.state.status, "answered");
  await writeFile(
    join(h.evidenceDirectory!, "native-E2.json"),
    JSON.stringify(
      {
        disposition: "pass",
        issue_id: issue,
        decision: retained,
        form: form.form_id ?? retained.form_id,
        apply_admitted: false,
        restart: "same retained native decision and unanswered form",
      },
      null,
      2,
    ) + "\n",
    { mode: 0o600, flag: "wx" },
  );
  await h.invoke("abra_work_control", {
    issue_id: issue,
    action: "interrupt",
    request_id: "retire-unanswered-decision-fixture",
  });
  await eventually(
    async () =>
      (await h.invoke("abra_work_status", { issue_id: issue })).execution.stop_status ===
        "confirmed" || undefined,
    90000,
  );
}

/** E5 uses one ordinary issue; the disposable transport loses its first accepted prompt reply. */
export async function nativeLostPromptCase(h: NativeHarness) {
  const { TrialContext } = await import("../../evaluation/context.ts");
  const { createMigration } = await import("../../evaluation/migration.ts");
  const { migrationBatch } = await import("../../evaluation/migration-batch.ts");
  const { recoverLostPrompt } = await import("./lost-prompt.ts");
  const { answerCheckpoint } = await import("./approval-browser.ts");
  const context = new TrialContext(
    join(h.home, "lost-prompt-source"),
    AbortSignal.timeout(300000),
    JSON.parse(await readFile(join(h.evidenceDirectory!, "manifest.json"), "utf8")).limits,
  );
  await import("node:fs/promises").then((fs) => fs.mkdir(context.root, { mode: 0o700 }));
  const fixture = await createMigration(context);
  await h.invoke("abra_project_onboard", {
    id: "api",
    action: "register",
    path: fixture.paths.api,
    target_branch: "main",
    coding_execution: nativeEnvironment(),
    delivery: "branch",
    verification: [["node", "--check", "index.mjs"]],
  });
  const {
    client_key: _key,
    dependencies: _deps,
    ...task
  } = migrationBatch.tasks.find(({ client_key }) => client_key === "api-expand")!;
  const issue = (
    await h.invoke("abra_work_create", {
      ...task,
      request_id: "corpus-E5-native-prompt",
      dependencies: [],
    })
  ).issue.id;
  await h.invoke("abra_work_start", { issue_id: issue });
  const form = await h.invoke("abra_work_approve", { issue_id: issue, kind: "plan" });
  await answerCheckpoint(h, form.form_id, "approve", "native-E5-approval");
  await eventually(async () => recoverLostPrompt(h, issue), 90000);
  const done = await eventually(async () => {
    const row = await h.observeWork(issue);
    if (row.phase !== "completed") return undefined;
    return (await h.invoke("abra_work_status", { issue_id: issue })).execution;
  }, 180000);
  assert.ok(done.verification_receipt && done.review_receipt?.passed && done.delivery_receipt);
  assert.equal(done.retirement?.actors, "confirmed");
}
