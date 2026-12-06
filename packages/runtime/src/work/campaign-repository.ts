import type { DatabaseSync } from "node:sqlite";
import { Effect, Schema } from "effect";
import { CampaignId, IssueId } from "@abracode/contracts/identities";
import { canonicalJSON } from "../presentation/identity.ts";
import { ensure } from "../domain.ts";
import { committedScope } from "../invalidations.ts";
import { runTransaction, sqlEffect } from "./sqlite.ts";
import type { BatchRepository } from "./batch-repository.ts";
import { batchItemRequest } from "./batch.ts";
import {
  CampaignInputSchema,
  campaignBatchRequest,
  campaignId,
  normalizeCampaign,
  type CampaignInput,
} from "./campaign.ts";

export class CampaignRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly batches: BatchRepository,
  ) {}

  private read(id: CampaignId) {
    const row = this.db.prepare("SELECT request_input FROM campaigns WHERE id=?").get(id);
    ensure(row, "CAMPAIGN_MISSING", "Campaign is unavailable in this controller");
    const definition = normalizeCampaign(
      Schema.decodeSync(Schema.fromJsonString(CampaignInputSchema), { reportInput: false })(
        String(row.request_input),
      ),
    );
    ensure(
      campaignId(definition.request_id) === id,
      "CAMPAIGN_RECEIPT",
      "Campaign request identity changed",
    );
    const stages = this.db
      .prepare(
        "SELECT stage_key,ordinal,definition_json FROM campaign_stages WHERE campaign_id=? ORDER BY ordinal",
      )
      .all(id);
    ensure(
      stages.length === definition.stages.length &&
        stages.every(
          (stage, index) =>
            stage.stage_key === definition.stages[index]!.key &&
            stage.ordinal === index &&
            String(stage.definition_json) === canonicalJSON(definition.stages[index]),
        ),
      "CAMPAIGN_RECEIPT",
      "Campaign stage definitions are incomplete or changed",
    );
    const rows = this.db
      .prepare(
        "SELECT m.*,i.repository_id,i.request_id FROM campaign_members m JOIN issues i ON i.id=m.issue_id WHERE campaign_id=? ORDER BY member_key",
      )
      .all(id);
    ensure(
      rows.every((row) => {
        const task = definition.tasks.find((t) => t.client_key === row.member_key);
        return (
          task &&
          task.repository_id === row.repository_id &&
          row.request_id ===
            batchItemRequest(campaignBatchRequest(definition.request_id), task.client_key)
        );
      }),
      "CAMPAIGN_RECEIPT",
      "Campaign issue mapping changed",
    );
    const members = rows.map((row) => ({
      key: String(row.member_key),
      stage_key: String(row.stage_key),
      issue_id: IssueId.make(String(row.issue_id)),
      base_checkpoint: Schema.decodeSync(Schema.fromJsonString(Schema.String))(
        String(row.source_json),
      ),
    }));
    ensure(
      members.length === definition.tasks.length &&
        members.every(
          (m) =>
            definition.tasks.some((t) => t.client_key === m.key) &&
            definition.stages.some((s) => s.key === m.stage_key && s.members.includes(m.key)) &&
            definition.bases[m.key] === m.base_checkpoint,
        ),
      "CAMPAIGN_RECEIPT",
      "Campaign member mapping is incomplete or changed",
    );
    return { id, definition, members };
  }
  get(id: CampaignId) {
    return sqlEffect(() => runTransaction(this.db, () => this.read(id), false));
  }
  forMember(issue: IssueId) {
    return sqlEffect(() =>
      runTransaction(
        this.db,
        () => {
          const row = this.db
            .prepare("SELECT campaign_id FROM campaign_members WHERE issue_id=?")
            .get(issue);
          return row ? this.read(CampaignId.make(String(row.campaign_id))) : undefined;
        },
        false,
      ),
    );
  }
  memberships(issues: readonly IssueId[]) {
    return sqlEffect(
      () =>
        new Map(
          this.db
            .prepare(
              "SELECT issue_id,campaign_id FROM campaign_members WHERE issue_id IN (SELECT value FROM json_each(?))",
            )
            .all(JSON.stringify(issues))
            .map((row) => [
              IssueId.make(String(row.issue_id)),
              CampaignId.make(String(row.campaign_id)),
            ]),
        ),
    );
  }
  create(input: CampaignInput) {
    return sqlEffect((at) =>
      runTransaction(this.db, () => {
        const definition = normalizeCampaign(input),
          id = campaignId(definition.request_id);
        const previous = this.db
          .prepare("SELECT id,request_input FROM campaigns WHERE request_id=?")
          .get(definition.request_id);
        if (previous) {
          ensure(
            canonicalJSON(normalizeCampaign(JSON.parse(String(previous.request_input)))) ===
              canonicalJSON(definition),
            "REQUEST_REBIND",
            "Campaign request belongs to different immutable input",
          );
          return this.read(CampaignId.make(String(previous.id)));
        }
        ensure(
          !this.db
            .prepare(
              "SELECT request_id FROM issues WHERE request_id=? UNION ALL SELECT request_id FROM work_batches WHERE request_id IN (?,?)",
            )
            .get(
              definition.request_id,
              definition.request_id,
              campaignBatchRequest(definition.request_id),
            ),
          "REQUEST_REBIND",
          "Campaign identity or member batch already belongs to ordinary intake",
        );
        const batch = this.batches.commitBatch(
          { request_id: campaignBatchRequest(definition.request_id), tasks: definition.tasks },
          at,
        );
        this.db
          .prepare("INSERT INTO campaigns(id,request_id,request_input) VALUES(?,?,?)")
          .run(id, definition.request_id, canonicalJSON(definition));
        for (const [ordinal, stage] of definition.stages.entries())
          this.db
            .prepare(
              "INSERT INTO campaign_stages(campaign_id,stage_key,ordinal,definition_json) VALUES(?,?,?,?)",
            )
            .run(id, stage.key, ordinal, canonicalJSON(stage));
        for (const task of batch.tasks) {
          const stage = definition.stages.find((stage) => stage.members.includes(task.client_key))!;
          this.db
            .prepare(
              "INSERT INTO campaign_members(campaign_id,stage_key,member_key,issue_id,source_json) VALUES(?,?,?,?,?)",
            )
            .run(
              id,
              stage.key,
              task.client_key,
              task.issue.id,
              JSON.stringify(definition.bases[task.client_key]),
            );
        }
        return this.read(id);
      }),
    ).pipe(Effect.tap(() => committedScope({ finder: true, work_all: true })));
  }
}
export type CampaignRecord = Effect.Success<ReturnType<CampaignRepository["get"]>>;
