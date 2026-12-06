import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import type { MissionView } from "@abracode/contracts/web/missions";
import type { Declaration } from "./corpus.ts";
import { digest } from "./corpus.ts";
import { canonicalJSON } from "../../src/presentation/identity.ts";

/** Independent deterministic output audit against raw owned storage and the predeclared goal.
 * It imports no read-model or UI implementation and grants no workflow authority. */
export function reviewMissionOutput(
  home: string,
  root: string,
  view: MissionView,
  declaration: Declaration,
) {
  const graph = new DatabaseSync(join(home, ".abracode/work.sqlite"), { readOnly: true });
  const native = new DatabaseSync(join(root, "data/opencode/opencode.db"), { readOnly: true });
  try {
    const request = declaration.native_migration;
    assert.equal(view.goal, request.goal);
    assert.deepEqual(view.acceptance, request.acceptance);
    const outcomes = [];
    let nextDecision: string | null = null;
    let failedStage: string | null = null;
    let acceptedStages = 0;
    for (const stage of view.stages) {
      const pointer = graph
        .prepare(
          "SELECT accepted_operation_id FROM campaign_stages WHERE campaign_id=? AND stage_key=?",
        )
        .get(view.id, stage.key);
      assert.equal(stage.accepted?.operation_id, pointer?.accepted_operation_id ?? undefined);
      if (pointer?.accepted_operation_id) acceptedStages++;
      const latest = graph
        .prepare(
          "SELECT custody_json FROM campaign_checks WHERE campaign_id=? AND stage_key=? ORDER BY generation DESC LIMIT 1",
        )
        .get(view.id, stage.key);
      if (
        !pointer?.accepted_operation_id &&
        latest &&
        JSON.parse(String(latest.custody_json)).error
      )
        failedStage ??= stage.key;
      for (const member of stage.members) {
        const issue = graph
          .prepare("SELECT title,status FROM issues WHERE id=?")
          .get(member.issue_id)!;
        const raw = native
          .prepare("SELECT value FROM kv WHERE key=?")
          .get("plugin:00610062007200610063006f00640065:execution/" + member.issue_id)?.value;
        const e = raw ? JSON.parse(String(raw)) : undefined;
        assert.equal(member.title, issue.title);
        assert.equal(member.status, issue.status);
        assert.equal(member.phase, e?.current_phase ?? "not_started");
        assert.equal(member.delivered, e?.delivered_commit);
        assert.equal(member.verified, Boolean(e?.verification_receipt));
        assert.equal(member.reviewed, e?.review_receipt?.passed === true);
        assert.equal(member.cleanup === "confirmed", e?.retirement?.actors === "confirmed");
        if (e?.current_phase === "awaiting_plan_approval") {
          assert.equal(member.owner, "human");
          nextDecision ??=
            e.approval_receipts.find(
              (a: any) => a.kind === "plan" && !a.authorized_at && !a.rejected_at,
            )?.form_id ?? null;
        }
        outcomes.push({
          issue_id: member.issue_id,
          delivered: Boolean(member.delivered),
          compatible_stage: Boolean(stage.accepted),
          cleanup_confirmed: member.cleanup === "confirmed",
        });
      }
    }
    return {
      kind: "independent-deterministic-output-review",
      passed: true,
      projection_digest: digest(canonicalJSON(view)),
      oracle:
        "Frozen goal plus raw issue, execution and accepted-operation storage; no UI/read-model imports",
      outcomes,
      frozen_answers: {
        goal: request.goal,
        blocker_and_owner: nextDecision
          ? "Exact scope approval is waiting on the human"
          : failedStage
            ? `Independent compatibility failed for ${failedStage}; controller owns the stage gate`
            : "No human decision or failed retained compatibility check in this observation",
        next_decision:
          nextDecision ??
          "No pending scope form; independent compatibility and source evidence decide progression",
        delivered_vs_accepted: {
          delivered_members: outcomes.filter((o) => o.delivered).length,
          accepted_stages: acceptedStages,
          cleaned_members: outcomes.filter((o) => o.cleanup_confirmed).length,
        },
      },
      human_reviewers: 0,
      human_comprehension: "unmeasured",
    };
  } finally {
    graph.close();
    native.close();
  }
}
