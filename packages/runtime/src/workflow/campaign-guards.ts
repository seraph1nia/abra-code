import { Effect } from "effect";
import { timestamp } from "@abracode/contracts/identities";
import type { Execution } from "../domain.ts";
import type { IssueId } from "@abracode/contracts/identities";
import { type Records } from "../storage/store.ts";
import type { WorkGraph } from "../work/graph.ts";
import type { CampaignObservations } from "./campaign-observations.ts";

/** Mutation preflights invalidate clearance; observations alone never repair or revoke it. */
export class CampaignGuards {
  constructor(
    private records: Records,
    private work: WorkGraph,
    private observations: CampaignObservations,
  ) {}
  private invalidate = (issue: IssueId, code: string) =>
    Effect.gen({ self: this }, function* () {
      // Missing clearance refuses this action; it is not evidence that an earlier
      // accepted source changed. Preserve valid prefix receipts for recovery.
      if (code === "CAMPAIGN_CHECK_REQUIRED" || code === "CAMPAIGN_DISABLED") return;
      const campaign = yield* this.work.campaigns.forMember(issue);
      if (campaign)
        for (const stage of campaign.definition.stages)
          yield* this.work.campaignChecks.invalidate(campaign.id, stage.key, code);
    });
  admissionBase = (issue: IssueId) =>
    this.observations
      .base(issue)
      .pipe(Effect.tapError((error) => this.invalidate(issue, error.code)));
  beforeAdmission = (e: Execution) =>
    this.observations
      .assertExecution(e)
      .pipe(Effect.tapError((error) => this.invalidate(e.issue_id, error.code)));
  beforePublication = (e: Execution) =>
    this.observations
      .assertExecution(e, true)
      .pipe(Effect.tapError((error) => this.invalidate(e.issue_id, error.code)));
  afterPublication = Effect.fn("Campaign.afterPublication")(
    { self: this },
    function* (e: Execution) {
      if (!e.campaign_source) return e;
      const result = yield* this.beforePublication(e).pipe(Effect.result);
      // Preserve the first observed post-write fault. Later cleanup may observe the
      // invalidated pointer rather than the original moved ref; it must not erase that cause.
      if (e.campaign_stale || result._tag === "Success") return e;
      return yield* this.records.commitOwned(e, {
        campaign_stale: {
          at: yield* timestamp,
          code: result.failure.code,
          reason: result.failure.message.slice(0, 4096),
        },
      });
    },
  );
}
