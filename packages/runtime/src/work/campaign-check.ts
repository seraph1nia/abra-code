import { Schema } from "effect";
import {
  CampaignId,
  Commit,
  ContentHash,
  ExecutionId,
  GitTree,
  Identifier,
  IssueId,
  OperationId,
  RepositoryId,
  AbsolutePath,
  Timestamp,
  RequestId,
} from "@abracode/contracts/identities";
import { Count, DeliveryReceiptSchema } from "@abracode/contracts/primitives";
import { CommandResult } from "@abracode/contracts/workflow/worker-channel";
import { resourceActor } from "../storage/contracts.ts";
import { AxEnvironment } from "../config/contracts.ts";
import { ensure } from "../domain.ts";

export const CheckpointSource = Schema.Struct({
  repository_id: RepositoryId,
  head: Commit,
  tree: GitTree,
  ref: Schema.NonEmptyString,
  member: Schema.optional(
    Schema.Struct({
      key: Identifier,
      issue_id: IssueId,
      execution_id: ExecutionId,
      delivery: DeliveryReceiptSchema,
      evidence_hash: ContentHash,
    }),
  ),
});
export const CheckpointInput = Schema.Struct({
  campaign_id: CampaignId,
  stage_key: Identifier,
  definition_digest: ContentHash,
  oracle_digest: ContentHash,
  vector: Schema.Array(CheckpointSource).check(Schema.isMinLength(2), Schema.isMaxLength(3)),
  members: Schema.Array(CheckpointSource).check(Schema.isMaxLength(32)),
  combinations: Schema.Array(
    Schema.Struct({
      key: Identifier,
      sources: Schema.Array(CheckpointSource).check(Schema.isMinLength(2), Schema.isMaxLength(3)),
    }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(16)),
});
export const CampaignCheckCustody = Schema.Struct({
  state: Schema.Literals(["prepared", "provisioning", "active", "retired"]),
  environment: AxEnvironment,
  artifact_path: AbsolutePath,
  stop_requested: Schema.optional(Schema.Literal(true)),
  invalidated: Schema.optional(Schema.Literal(true)),
  command_index: Schema.optional(Count),
  command_started_at: Schema.optional(Count),
  actor: Schema.optional(resourceActor),
  composite: Schema.optional(
    Schema.Struct({ directory: AbsolutePath, head: Commit, tree: GitTree }),
  ),
  error: Schema.optional(Schema.String.check(Schema.isMaxLength(4096))),
});
export const CampaignCheckResult = Schema.Struct({
  head: Commit,
  actor: resourceActor,
  results: Schema.Array(CommandResult).check(Schema.isMaxLength(16)),
  at: Timestamp,
});
export const CampaignCheckRecord = Schema.Struct({
  operation_id: OperationId,
  campaign_id: CampaignId,
  stage_key: Identifier,
  generation: Count,
  input_hash: ContentHash,
  input: CheckpointInput,
  custody: CampaignCheckCustody,
  result: Schema.optional(CampaignCheckResult),
});
export type CampaignCheckRecord = typeof CampaignCheckRecord.Type;
export const CampaignCheckRequest = Schema.Union([
  Schema.Struct({
    action: Schema.Literal("start"),
    campaign_id: CampaignId,
    stage: Identifier,
    request_id: RequestId,
  }),
  Schema.Struct({ action: Schema.Literals(["status", "stop"]), operation_id: OperationId }),
]);
export const CampaignCheckSummary = Schema.Struct({
  operation_id: OperationId,
  campaign_id: CampaignId,
  stage: Identifier,
  generation: Count,
  input_hash: ContentHash,
  state: CampaignCheckCustody.fields.state,
  stop_requested: Schema.Boolean,
  accepted: Schema.Boolean,
  error: Schema.optional(Schema.String.check(Schema.isMaxLength(4096))),
  commands: Schema.Array(
    Schema.Struct({
      exit: CommandResult.fields.exit,
      timed_out: Schema.Boolean,
      overflow: Schema.Boolean,
      mutated: Schema.Boolean,
    }),
  ).check(Schema.isMaxLength(16)),
});
export function campaignTaskIdentity(check: CampaignCheckRecord) {
  ensure(check.custody.composite, "CAMPAIGN_CHECK_SOURCE", "Composite source has not been frozen");
  return {
    kind: "campaign-check" as const,
    campaign_id: check.campaign_id,
    stage: check.stage_key,
    operation_id: check.operation_id,
    generation: check.generation,
    input_hash: check.input_hash,
    head: check.custody.composite.head,
  };
}
