import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { readFile, writeFile } from "node:fs/promises";
import { Ax } from "../../../src/sandbox/ax.ts";
import { nativeDomain } from "../../../src/opencode/native-call.ts";
import { Effect } from "effect";
import { OperationId } from "@abracode/contracts/identities";
import { CampaignCheckRepository } from "../../../src/work/campaign-check-repository.ts";
import type { CampaignInput } from "../../../src/work/campaign.ts";
import type { NativeHarness } from "../native-harness.ts";
import { eventually } from "../native-timing.ts";
import { run } from "../../effects.ts";
import { answerCheckpoint } from "./approval-browser.ts";

/** Read-only observations of this fixture's retained graph, including uncertain native custody. */
export async function nativeMissionCheck(h: NativeHarness, operation: string) {
  const db = new DatabaseSync(join(h.home, ".abracode/work.sqlite"), { readOnly: true });
  try {
    return await run(new CampaignCheckRepository(db).get(OperationId.make(operation)));
  } finally {
    db.close();
  }
}
function reservation(h: NativeHarness) {
  const db = new DatabaseSync(join(h.root, "data/opencode/opencode.db"), { readOnly: true });
  try {
    const value = db
      .prepare("SELECT value FROM kv WHERE key=?")
      .get("plugin:00610062007200610063006f00640065:campaign-check/reservation")?.value;
    return value ? JSON.parse(String(value)) : undefined;
  } finally {
    db.close();
  }
}
export async function restartDuringMissionCheck(
  h: NativeHarness,
  operation: string,
  input: CampaignInput,
  receipt: unknown,
) {
  const before = await eventually(async () => {
    const c = await nativeMissionCheck(h, operation);
    return c.custody.command_index === 0 && c.custody.actor ? c : undefined;
  }, 30000);
  const proof = {
    operation_id: operation,
    actor_uid: before.custody.actor!.uid,
    input_hash: before.input_hash,
    generation: before.generation,
    head: before.custody.composite?.head,
  };
  await writeFile(
    join(h.evidenceDirectory!, "restart-check-intent.json"),
    JSON.stringify(proof) + "\n",
    { flag: "wx", mode: 0o600 },
  );
  const member = (receipt as { members: Array<{ issue_id: string }> }).members[0]!;
  const overview = await h.observer.overview(
    { issue_id: member.issue_id as import("@abracode/contracts/identities").IssueId },
    h.loc,
  );
  assert.ok(overview.mission);
  const query = {
    campaign_id: overview.mission.id,
    controller_id: overview.mission.controller_id,
    operation_id: before.operation_id,
  };
  const projection = await h.observer.mission(query, h.loc);
  await h.restart(5000);
  const reopened = await h.observer.mission(query, h.loc);
  assert.equal(reopened.id, projection.id);
  assert.equal(reopened.controller_id, projection.controller_id);
  assert.equal(
    reopened.stages
      .find((s) => s.key === before.stage_key)!
      .history.some((c) => c.operation_id === before.operation_id),
    true,
  );
  assert.deepEqual(await h.invoke("abra_work_create_campaign", input), receipt);
  const after = await nativeMissionCheck(h, operation);
  assert.equal(after.operation_id, before.operation_id);
  assert.equal(after.input_hash, before.input_hash);
  assert.equal(after.generation, before.generation);
  assert.equal(after.custody.actor?.uid, before.custody.actor?.uid);
  await writeFile(
    join(h.evidenceDirectory!, "restart-check-observed.json"),
    JSON.stringify({ ...proof, observed_actor_uid: after.custody.actor?.uid }) + "\n",
    { flag: "wx", mode: 0o600 },
  );
  return {
    kind: "controller-restart",
    operation_id: operation,
    actor_uid: before.custody.actor!.uid,
    input_hash: before.input_hash,
    generation: before.generation,
  };
}
export async function exerciseMissionStop(
  h: NativeHarness,
  campaign: string,
  input: CampaignInput,
) {
  const task = input.tasks.find((t) => t.client_key === "api-expand")!;
  const { client_key: _key, dependencies: _deps, ...work } = task;
  const unrelated = (
    await h.invoke("abra_work_create", {
      ...work,
      title: "Unrelated API fixture",
      dependencies: [],
      request_id: "unrelated-command-capacity",
    })
  ).issue.id;
  await h.invoke("abra_work_start", { issue_id: unrelated });
  const approval = await h.invoke("abra_work_approve", { issue_id: unrelated, kind: "plan" });
  assert.ok(approval.form_id);
  const started = await h.invoke("abra_work_check_campaign", {
    action: "start",
    campaign_id: campaign,
    stage: "expand",
    request_id: "stop-expand-check",
  });
  const before = await eventually(async () => {
    const c = await nativeMissionCheck(h, started.operation_id);
    return c.custody.command_index === 0 ? c : undefined;
  }, 30000);
  assert.equal(reservation(h)?.operation_id, started.operation_id);
  const stop = await h.invoke("abra_work_check_campaign", {
    action: "stop",
    operation_id: started.operation_id,
  });
  const marker = join(h.evidenceDirectory!, "retirement-fault.json");
  await eventually(async () => readFile(marker, "utf8").catch(() => undefined), 30000);
  assert.equal(
    reservation(h)?.operation_id,
    started.operation_id,
    "Uncertain durable retirement retains capacity",
  );
  const paused = await nativeMissionCheck(h, started.operation_id);
  assert.equal(paused.custody.state, "active");
  const time = performance.now();
  await h.invoke("abra_work_status", { issue_id: unrelated });
  await answerCheckpoint(h, approval.form_id, "approve", "mission-unrelated-during-retirement");
  const unrelated_read_and_approval_ms = performance.now() - time;
  await writeFile(marker + ".release", "release\n", { flag: "wx", mode: 0o600 });
  const retired = await eventually(async () => {
    const c = await h.invoke("abra_work_check_campaign", {
      action: "status",
      operation_id: started.operation_id,
    });
    return c.state === "retired" && reservation(h)?.state === "released" ? c : undefined;
  }, 30000);
  if (stop.stop_requested) assert.equal(retired.accepted, false);
  assert.equal(
    (await nativeMissionCheck(h, started.operation_id)).custody.actor?.uid,
    before.custody.actor?.uid,
  );
  await eventually(async () => {
    const row = await h.observeWork(unrelated);
    if (!["completed", "failed", "blocked", "recovery_required"].includes(row.phase ?? ""))
      return undefined;
    const e = (await h.invoke("abra_work_status", { issue_id: unrelated })).execution;
    if (["failed", "blocked", "recovery_required"].includes(e.current_phase))
      throw Object.assign(Error(e.error_or_recovery_reason), { terminal: true });
    return e.current_phase === "completed" ? e : undefined;
  }, 120000);
  const recheck = await h.invoke("abra_work_check_campaign", {
    action: "start",
    campaign_id: campaign,
    stage: "expand",
    request_id: "after-stopped-check",
  });
  const accepted = await eventually(async () => {
    const c = await h.invoke("abra_work_check_campaign", {
      action: "status",
      operation_id: recheck.operation_id,
    });
    return c.accepted ? c : undefined;
  }, 60000);
  return {
    kind: "stop-and-retirement",
    operation_id: started.operation_id,
    actor_uid: before.custody.actor?.uid,
    stop_requested: stop.stop_requested,
    retired,
    unrelated_issue: unrelated,
    unrelated_read_and_approval_ms,
    recheck: accepted,
  };
}

export async function unrelatedAfterCompatibilityFailure(h: NativeHarness, input: CampaignInput) {
  const { client_key: _key, dependencies: _deps, ...task } = input.tasks[0]!;
  const issue = (
    await h.invoke("abra_work_create", {
      ...task,
      request_id: "unrelated-after-compatibility-failure",
      dependencies: [],
      title: "Independent fixture after failed compatibility",
    })
  ).issue.id;
  await h.invoke("abra_work_start", { issue_id: issue });
  const approval = await h.invoke("abra_work_approve", { issue_id: issue, kind: "plan" });
  await answerCheckpoint(h, approval.form_id, "approve", "unrelated-after-failed-compatibility");
  const completed = await eventually(async () => {
    const row = await h.observeWork(issue);
    if (!["completed", "failed", "blocked", "recovery_required"].includes(row.phase ?? ""))
      return undefined;
    const e = (await h.invoke("abra_work_status", { issue_id: issue })).execution;
    if (["failed", "blocked", "recovery_required"].includes(e.current_phase))
      throw Object.assign(Error(e.error_or_recovery_reason), { terminal: true });
    return e.current_phase === "completed" ? e : undefined;
  }, 180000);
  assert.ok(completed.delivery_receipt && completed.review_receipt?.passed);
  assert.equal(completed.retirement?.actors, "confirmed");
  return {
    kind: "unrelated-after-compatibility-failure",
    issue_id: issue,
    delivered: completed.delivered_commit,
    retired: true,
  };
}

export async function recoverLostMissionPrompt(h: NativeHarness, issue: string) {
  const marker = await readFile(join(h.home, "accepted-remote-prompt.json"), "utf8").catch(
    () => undefined,
  );
  if (!marker) return undefined;
  const receipt = JSON.parse(marker);
  const execution = () => {
    const db = new DatabaseSync(join(h.root, "data/opencode/opencode.db"), { readOnly: true });
    try {
      return JSON.parse(
        String(
          db
            .prepare("SELECT value FROM kv WHERE key=?")
            .get("plugin:00610062007200610063006f00640065:execution/" + issue)!.value,
        ),
      );
    } finally {
      db.close();
    }
  };
  const before = execution();
  const route = before.sandbox_actor.current;
  assert.equal(route.assignment.session_id, receipt.id);
  assert.equal(route.assignment.prompt_id, receipt.message);
  await h.restart(5000);
  const after = execution();
  assert.equal(after.sandbox_actor.current.assignment.actor_uid, route.assignment.actor_uid);
  assert.equal(after.sandbox_actor.current.assignment.session_id, receipt.id);
  assert.equal(after.sandbox_actor.current.assignment.prompt_id, receipt.message);
  const tasks = new Ax(route.environment);
  let original_messages: number;
  try {
    const actor = {
      name: route.name,
      uid: route.assignment.actor_uid,
      profile_uid: route.profile_uid,
      ax: route.ax,
    };
    const messages = await Effect.runPromise(
      tasks.withClient(actor, (c) => nativeDomain(c.session).context({ sessionID: receipt.id })),
    );
    original_messages = messages.filter(
      (m) => m.id === receipt.message && m.type === "user",
    ).length;
    assert.equal(original_messages, 1);
  } finally {
    tasks.close();
  }
  const proof = {
    kind: "lost-native-prompt-reply",
    issue_id: issue,
    actor_uid: route.assignment.actor_uid,
    session_id: receipt.id,
    prompt_id: receipt.message,
    original_messages,
    replacement_allocations: 0,
  };
  await writeFile(
    join(h.evidenceDirectory!, "native-E5.json"),
    JSON.stringify({ disposition: "pass", ...proof }, null, 2) + "\n",
    { mode: 0o600, flag: "wx" },
  );
  return proof;
}
