import { Effect } from "effect";
import { CampaignBase } from "@abracode/contracts/workflow/campaign-check";
import { ContentHash, GitTree, type IssueId } from "@abracode/contracts/identities";
import { decode } from "../decode.ts";
import { type Config, type Execution, type ReadinessBlocker, ensure } from "../domain.ts";
import { WorkflowError } from "../errors.ts";
import type { Records } from "../storage/store.ts";
import type { WorkGraph } from "../work/graph.ts";
import type { Git } from "../git/repository.ts";
import type { CampaignRecord } from "../work/campaign-repository.ts";
import { CheckpointInput, CheckpointSource } from "../work/campaign-check.ts";
import { oracleDigest } from "../work/campaign.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import { sha256 } from "../digest.ts";

const hash = (value: unknown) => ContentHash.make(sha256(canonicalJSON(value)));
/** Observations cannot accept a stage, dispatch a worker or repair a missing receipt. */
export class CampaignObservations {
  constructor(
    private config: Config,
    private records: Records,
    private work: WorkGraph,
    private git: Git,
  ) {}

  private preserved = Effect.fn("Campaign.preserved")(
    { self: this },
    function* (source: typeof CheckpointSource.Type) {
      const project = yield* this.records.project(source.repository_id);
      if (!project)
        return yield* new WorkflowError(
          "CAMPAIGN_SCOPE",
          "Campaign repository is unavailable in this controller",
        );
      yield* this.git.validate(project);
      const remote = yield* this.git
        .run(project.path, ["ls-remote", project.remote, source.ref], {
          deadline_ms: 5000,
          max_output_bytes: 32768,
        })
        .pipe(
          Effect.mapError(
            () =>
              new WorkflowError(
                "CAMPAIGN_SOURCE",
                "Campaign source preservation is unavailable for " + project.id,
              ),
          ),
        );
      if (remote !== `${source.head}\t${source.ref}`)
        return yield* new WorkflowError(
          "CAMPAIGN_STALE",
          `Campaign source changed: ${source.repository_id} ${source.ref}; preserve the expected revision and independently recheck the checkpoint`,
        );
      return source;
    },
  );
  private initial = Effect.fn("Campaign.initial")(
    { self: this },
    function* (campaign: CampaignRecord) {
      const vector: Array<typeof CheckpointSource.Type> = [];
      for (const source of campaign.definition.repositories) {
        const project = yield* this.records.project(source.repository_id);
        if (!project)
          return yield* new WorkflowError(
            "CAMPAIGN_SCOPE",
            "Campaign repository is unavailable in this controller",
          );
        const tree = yield* this.git.run(project.path, [
          "rev-parse",
          "--verify",
          "--end-of-options",
          source.head + "^{tree}",
        ]);
        vector.push(yield* this.preserved({ ...source, tree: GitTree.make(tree) }));
      }
      return {
        vector,
        input_hash: hash({ campaign: campaign.id, definition: campaign.definition, vector }),
      };
    },
  );
  private delivered = Effect.fn("Campaign.delivered")(
    { self: this },
    function* (campaign: CampaignRecord, key: string) {
      const member = campaign.members.find((m) => m.key === key)!;
      const issue = yield* this.work.show(member.issue_id);
      const e = yield* this.records.execution(member.issue_id);
      const publication = e?.finishing?.publication;
      if (
        issue.status !== "closed" ||
        !e ||
        e.current_phase !== "completed" ||
        e.retirement?.actors !== "confirmed" ||
        !e.delivered_commit ||
        !e.delivery_receipt ||
        !e.object_directory ||
        !e.review_receipt?.passed ||
        !e.verification_receipt ||
        !publication ||
        publication.commit !== e.delivered_commit ||
        publication.review !== e.review_receipt.fingerprint ||
        publication.verification !== e.verification_receipt.fingerprint
      )
        return yield* new WorkflowError(
          "CAMPAIGN_MEMBER",
          `Campaign member ${key} requires its ordinary verified delivery and confirmed retirement`,
        );
      const tree = GitTree.make(
        yield* this.git.run(e.object_directory, [
          "rev-parse",
          "--verify",
          "--end-of-options",
          e.delivered_commit + "^{tree}",
        ]),
      );
      if (tree !== publication.archived_tree)
        return yield* new WorkflowError(
          "CAMPAIGN_STALE",
          "Delivered member differs from its reviewed publication",
        );
      return yield* this.preserved(
        yield* decode(
          CheckpointSource,
          {
            repository_id: e.repository_id,
            head: e.delivered_commit,
            tree,
            ref: `refs/heads/${e.branch}`,
            member: {
              key,
              issue_id: e.issue_id,
              execution_id: e.execution_id,
              delivery: e.delivery_receipt,
              evidence_hash: hash({
                verification: e.verification_receipt,
                review: e.review_receipt,
                publication,
                approvals: e.approval_receipts,
                retirement: e.retirement,
              }),
            },
          },
          "Campaign checkpoint source",
        ),
      );
    },
  );
  input = Effect.fn("Campaign.input")(
    { self: this },
    function* (
      campaign: CampaignRecord,
      index: number,
    ): Effect.fn.Return<typeof CheckpointInput.Type, import("../domain.ts").CrewError> {
      const stage = campaign.definition.stages[index];
      if (!stage)
        return yield* new WorkflowError("CAMPAIGN_STAGE", "Campaign stage is unavailable");
      const previous = yield* this.checkpoint(campaign, index - 1);
      const initial = yield* this.initial(campaign);
      const sources = new Map<string, typeof CheckpointSource.Type>();
      const needed = new Set([
        ...stage.members,
        ...stage.combinations.flatMap((c) =>
          Object.values(c.sources).filter((key) => key !== "initial"),
        ),
      ]);
      for (const key of needed) sources.set(key, yield* this.delivered(campaign, key));
      const vector = previous.vector.map((source) =>
        stage.outputs[source.repository_id]
          ? sources.get(stage.outputs[source.repository_id]!)!
          : source,
      );
      return yield* decode(
        CheckpointInput,
        {
          campaign_id: campaign.id,
          stage_key: stage.key,
          definition_digest: hash(campaign.definition),
          oracle_digest: ContentHash.make(oracleDigest(stage.oracle)),
          vector,
          members: stage.members.map((key) => sources.get(key)!),
          combinations: stage.combinations.map((c) => ({
            key: c.key,
            sources: campaign.definition.repositories.map((r) =>
              c.sources[r.repository_id] === "initial"
                ? initial.vector.find((v) => v.repository_id === r.repository_id)!
                : sources.get(c.sources[r.repository_id]!)!,
            ),
          })),
        },
        "Campaign checkpoint input",
      );
    },
  );
  checkpoint = Effect.fn("Campaign.checkpoint")(
    { self: this },
    function* (
      campaign: CampaignRecord,
      index: number,
    ): Effect.fn.Return<
      { vector: ReadonlyArray<typeof CheckpointSource.Type>; input_hash: ContentHash },
      import("../domain.ts").CrewError
    > {
      if (index < 0) return yield* this.initial(campaign);
      const stage = campaign.definition.stages[index]!;
      const accepted = yield* this.work.campaignChecks.accepted(campaign.id, stage.key);
      if (
        !accepted ||
        accepted.campaign_id !== campaign.id ||
        accepted.stage_key !== stage.key ||
        accepted.custody.state !== "retired" ||
        accepted.custody.error ||
        accepted.custody.stop_requested ||
        accepted.custody.invalidated ||
        !accepted.custody.actor ||
        !accepted.custody.composite ||
        !accepted.result ||
        accepted.result.results.length !== stage.oracle.commands.length ||
        accepted.result.head !== accepted.custody.composite.head ||
        canonicalJSON(accepted.result.actor) !== canonicalJSON(accepted.custody.actor) ||
        accepted.result.results.some((r) => r.exit !== 0 || r.mutated || r.overflow || r.timed_out)
      )
        return yield* new WorkflowError(
          "CAMPAIGN_CHECK_REQUIRED",
          `Campaign ${campaign.id} stage ${stage.key} needs an accepted independent compatibility check and confirmed cleanup`,
        );
      const current = yield* this.input(campaign, index);
      if (
        accepted.input_hash !== hash(current) ||
        canonicalJSON(accepted.input) !== canonicalJSON(current)
      )
        return yield* new WorkflowError(
          "CAMPAIGN_STALE",
          `Campaign ${campaign.id} stage ${stage.key} has stale source or oracle evidence`,
        );
      return { vector: current.vector, input_hash: accepted.input_hash };
    },
  );
  base = Effect.fn("Campaign.base")(
    { self: this },
    function* (issue: IssueId, preservation = false) {
      const campaign = yield* this.work.campaigns.forMember(issue);
      if (!campaign) return undefined;
      return yield* this.memberBase(campaign, issue, preservation);
    },
  );
  private memberBase = Effect.fn("Campaign.memberBase")(
    { self: this },
    function* (campaign: CampaignRecord, issue: IssueId, preservation = false) {
      if (!preservation && this.config.mission_pilot !== true)
        return yield* new WorkflowError(
          "CAMPAIGN_DISABLED",
          "Campaign worker admission is disabled; retained reads and cleanup remain available",
        );
      const member = campaign.members.find((m) => m.issue_id === issue)!;
      const stage = campaign.definition.stages.findIndex((s) => s.key === member.stage_key);
      yield* this.checkpoint(campaign, stage - 1);
      const checkpoint =
        member.base_checkpoint === "initial"
          ? -1
          : campaign.definition.stages.findIndex((s) => s.key === member.base_checkpoint);
      const basis = yield* this.checkpoint(campaign, checkpoint);
      const task = campaign.definition.tasks.find((t) => t.client_key === member.key)!;
      const source = basis.vector.find((s) => s.repository_id === task.repository_id)!;
      return yield* decode(
        CampaignBase,
        {
          campaign_id: campaign.id,
          member_key: member.key,
          checkpoint: member.base_checkpoint,
          repository_id: task.repository_id,
          head: source.head,
          ref: source.ref,
          checkpoint_hash: basis.input_hash,
        },
        "Captured campaign base",
      );
    },
  );
  blockers = Effect.fn("Campaign.blockers")({ self: this }, function* (issues: readonly IssueId[]) {
    const membership = yield* this.work.campaigns.memberships(issues);
    const records = new Map(
      yield* Effect.forEach(
        new Set(membership.values()),
        (id) =>
          this.work.campaigns.get(id).pipe(
            Effect.result,
            Effect.map((record) => [id, record] as const),
          ),
        { concurrency: 4 },
      ),
    );
    const blockers = new Map<IssueId, ReadinessBlocker | undefined>();
    for (const [issue, id] of membership) {
      const record = records.get(id)!;
      const result =
        record._tag === "Success"
          ? yield* this.memberBase(record.success, issue).pipe(Effect.result)
          : record;
      if (result._tag === "Failure")
        blockers.set(issue, { code: "dependency", message: result.failure.message });
    }
    return blockers;
  });
  assertExecution = Effect.fn("Campaign.assertExecution")(
    { self: this },
    function* (e: Execution, preservation = false) {
      const base = yield* this.base(e.issue_id, preservation);
      if (!base) {
        ensure(!e.campaign_source, "CAMPAIGN_STALE", "Captured campaign membership is unavailable");
        return;
      }
      ensure(
        e.base_commit === base.head && canonicalJSON(e.campaign_source) === canonicalJSON(base),
        "CAMPAIGN_STALE",
        "Captured campaign source or checkpoint changed; preserve the existing execution and restore matching evidence",
      );
    },
  );
}
