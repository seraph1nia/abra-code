import { Effect } from "effect";
import {
  ContentHash,
  timestamp,
  type CampaignId,
  type IssueId,
  type OperationId,
} from "@abracode/contracts/identities";
import { MissionView } from "@abracode/contracts/web/missions";
import { decode } from "../../decode.ts";
import type { Config } from "../../domain.ts";
import { WorkflowError } from "../../errors.ts";
import type { Records } from "../../storage/store.ts";
import type { WorkGraph } from "../../work/graph.ts";
import { oracleDigest } from "../../work/campaign.ts";
import type { CampaignCheckRecord } from "../../work/campaign-check.ts";
import type { CampaignObservations } from "../campaign-observations.ts";
import { sha256 } from "../../digest.ts";
import { canonicalJSON } from "../../presentation/identity.ts";

/** A bounded retained projection. No native inventory, prompts, acceptance writes or unrelated executions. */
export class MissionReads {
  constructor(
    private config: Config,
    private records: Records,
    private work: WorkGraph,
    private observations: CampaignObservations,
  ) {}
  private get controllerId() {
    return ContentHash.make(sha256(canonicalJSON([this.config.home, this.config.work_database])));
  }
  forMember = (issue: IssueId) =>
    this.work.campaigns
      .forMember(issue)
      .pipe(Effect.map((c) => (c ? { id: c.id, controller_id: this.controllerId } : undefined)));
  read = Effect.fn("MissionReads.read")(
    { self: this },
    function* (id: CampaignId, controller?: ContentHash, operation?: OperationId) {
      if (controller && controller !== this.controllerId)
        return yield* new WorkflowError(
          "CAMPAIGN_MISSING",
          "Mission is unavailable in this controller",
        );
      const revision = yield* this.work.revision;
      const recordsRevision = yield* this.records.observationRevision;
      const campaign = yield* this.work.campaigns.get(id);
      const selected = operation ? yield* this.work.campaignChecks.get(operation) : undefined;
      if (selected && selected.campaign_id !== id)
        return yield* new WorkflowError(
          "CAMPAIGN_MISSING",
          "Receipt is unavailable in this mission",
        );
      const summaries = yield* Effect.forEach(
        campaign.definition.stages,
        (stage) =>
          Effect.all({
            accepted: this.work.campaignChecks.accepted(id, stage.key),
            history: this.work.campaignChecks.history(id, stage.key),
          }),
        { concurrency: 3 },
      );
      const latest = summaries.findLastIndex((s) => s.accepted !== undefined);
      const freshness = yield* this.observations.checkpoint(campaign, latest).pipe(
        Effect.timeoutOrElse({
          duration: "10 seconds",
          orElse: () =>
            Effect.fail(
              new WorkflowError("CAMPAIGN_SOURCE", "Source observation exceeded its deadline"),
            ),
        }),
        Effect.match({
          onSuccess: () => ({ state: "observed" as const }),
          onFailure: (error) => ({
            state: error.code === "CAMPAIGN_STALE" ? ("stale" as const) : ("unavailable" as const),
            reason: error.message.slice(0, 8192),
          }),
        }),
      );
      const summary = (check: CampaignCheckRecord, accepted?: CampaignCheckRecord) => ({
        operation_id: check.operation_id,
        generation: check.generation,
        input_hash: check.input_hash,
        state: check.custody.state,
        accepted: check.operation_id === accepted?.operation_id,
        error: check.custody.error,
        stop_requested: check.custody.stop_requested === true,
      });
      const stages = yield* Effect.forEach(
        campaign.definition.stages,
        (stage, index) =>
          Effect.gen({ self: this }, function* () {
            const { accepted, history: recent } = summaries[index]!;
            const history =
              selected?.stage_key === stage.key
                ? [
                    selected,
                    ...recent.filter((c) => c.operation_id !== selected.operation_id),
                  ].slice(0, 8)
                : recent;
            const evidence =
              selected?.stage_key === stage.key ? selected : (accepted ?? history[0]);
            const members = yield* Effect.forEach(
              campaign.members.filter((m) => m.stage_key === stage.key),
              (m) =>
                Effect.gen({ self: this }, function* () {
                  const issue = yield* this.work.show(m.issue_id);
                  const observed = yield* this.records.execution(m.issue_id).pipe(Effect.result);
                  const e = observed._tag === "Success" ? observed.success : undefined;
                  const predecessor = index > 0 ? summaries[index - 1]!.accepted : undefined;
                  const prerequisite =
                    index > 0 && !predecessor
                      ? "Previous stage needs independent compatibility acceptance"
                      : freshness.state !== "observed"
                        ? freshness.reason
                        : undefined;
                  const rechecked =
                    freshness.state === "observed" &&
                    accepted?.input.members.some(
                      (source) =>
                        source.member?.issue_id === m.issue_id &&
                        source.member.execution_id === e?.execution_id &&
                        source.head === e?.delivered_commit,
                    );
                  return {
                    key: m.key,
                    issue_id: m.issue_id,
                    repository_id: issue.repository_id,
                    title: issue.title.slice(0, 8192),
                    dependencies: issue.dependencies,
                    base_checkpoint: m.base_checkpoint,
                    base: e?.base_commit,
                    phase: e?.current_phase ?? "not_started",
                    status: issue.status,
                    owner:
                      e?.current_phase === "awaiting_plan_approval" ||
                      e?.current_phase === "awaiting_merge"
                        ? "human"
                        : (e?.active_role ?? "controller"),
                    blocker:
                      observed._tag === "Failure"
                        ? "Retained execution is unavailable"
                        : ((!rechecked ? e?.campaign_stale?.reason : undefined) ??
                          e?.error_or_recovery_reason ??
                          (issue.status !== "closed" ? prerequisite : undefined)),
                    delivered: e?.delivered_commit,
                    publication_note: e?.campaign_stale
                      ? e.campaign_stale.reason +
                        (rechecked
                          ? "; exact delivered content has since passed an independent compatibility recheck"
                          : "; publication occurred and requires independent rechecking")
                      : undefined,
                    verified: !!e?.verification_receipt,
                    reviewed: e?.review_receipt?.passed === true,
                    cleanup:
                      e?.retirement?.actors === "confirmed"
                        ? ("confirmed" as const)
                        : e
                          ? ("retained" as const)
                          : ("not_started" as const),
                  };
                }),
              { concurrency: 4 },
            );
            return {
              key: stage.key,
              ordinal: index,
              oracle_digest: ContentHash.make(oracleDigest(stage.oracle)),
              accepted: accepted ? summary(accepted, accepted) : undefined,
              history: history.map((check) => summary(check, accepted)),
              vector:
                evidence?.input.vector.map((s) => ({
                  repository_id: s.repository_id,
                  head: s.head,
                  tree: s.tree,
                  ref: s.ref,
                })) ?? [],
              commands: (evidence?.result?.results ?? []).map((r) => ({
                ...r,
                output: r.output.slice(-8192),
              })),
              members,
            };
          }),
        { concurrency: 3 },
      );
      if (
        revision !== (yield* this.work.revision) ||
        recordsRevision !== (yield* this.records.observationRevision)
      )
        return yield* new WorkflowError(
          "OBSERVATION_CHANGED",
          "Campaign changed during observation; refresh this mission",
        );
      return yield* decode(
        MissionView,
        {
          id,
          controller_id: this.controllerId,
          goal: campaign.definition.goal,
          acceptance: campaign.definition.acceptance,
          observed_at: yield* timestamp,
          revision,
          enabled: this.config.mission_pilot === true,
          freshness,
          repositories: campaign.definition.repositories,
          stages,
        },
        "Mission observation",
      );
    },
  );
}
