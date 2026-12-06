import { Schema } from "effect";
import {
  CampaignId,
  Commit,
  ContentHash,
  GitTree,
  Identifier,
  IssueId,
  OperationId,
  RepositoryId,
  Timestamp,
} from "../identities.ts";
import { Count, exactParseOptions, PhaseSchema } from "../primitives.ts";

const text = Schema.String.check(Schema.isMaxLength(8192));
export const MissionQuery = Schema.Struct({
  campaign_id: CampaignId,
  controller_id: ContentHash,
  operation_id: Schema.optional(OperationId),
}).annotate(exactParseOptions);
export const MissionSelection = Schema.Struct({
  id: CampaignId,
  controller_id: ContentHash,
  stage: Schema.optional(Identifier),
  receipt: Schema.optional(OperationId),
});
export type MissionSelection = typeof MissionSelection.Type;
const source = Schema.Struct({
  repository_id: RepositoryId,
  head: Commit,
  tree: GitTree,
  ref: text,
});
const check = Schema.Struct({
  operation_id: OperationId,
  generation: Count,
  input_hash: ContentHash,
  state: Schema.Literals(["prepared", "provisioning", "active", "retired"]),
  accepted: Schema.Boolean,
  error: Schema.optional(text),
  stop_requested: Schema.Boolean,
});
export const MissionView = Schema.Struct({
  id: CampaignId,
  controller_id: ContentHash,
  goal: text,
  acceptance: Schema.Array(text).check(Schema.isMaxLength(32)),
  observed_at: Timestamp,
  revision: Schema.String,
  enabled: Schema.Boolean,
  freshness: Schema.Struct({
    state: Schema.Literals(["observed", "stale", "unavailable"]),
    reason: Schema.optional(text),
  }),
  repositories: Schema.Array(
    Schema.Struct({ repository_id: RepositoryId, head: Commit, ref: text }),
  ).check(Schema.isMinLength(2), Schema.isMaxLength(3)),
  stages: Schema.Array(
    Schema.Struct({
      key: Identifier,
      ordinal: Count,
      oracle_digest: ContentHash,
      accepted: Schema.optional(check),
      history: Schema.Array(check).check(Schema.isMaxLength(8)),
      vector: Schema.Array(source).check(Schema.isMaxLength(3)),
      commands: Schema.Array(
        Schema.Struct({
          exit: Schema.Int,
          output: text,
          timed_out: Schema.Boolean,
          overflow: Schema.Boolean,
          mutated: Schema.Boolean,
        }),
      ).check(Schema.isMaxLength(16)),
      members: Schema.Array(
        Schema.Struct({
          key: Identifier,
          issue_id: IssueId,
          repository_id: RepositoryId,
          title: text,
          dependencies: Schema.Array(IssueId).check(Schema.isMaxLength(256)),
          base_checkpoint: Identifier,
          base: Schema.optional(Commit),
          phase: Schema.Union([PhaseSchema, Schema.Literal("not_started")]),
          status: Schema.Literals(["open", "in_progress", "blocked", "closed"]),
          owner: text,
          blocker: Schema.optional(text),
          delivered: Schema.optional(Commit),
          publication_note: Schema.optional(text),
          verified: Schema.Boolean,
          reviewed: Schema.Boolean,
          cleanup: Schema.Literals(["confirmed", "retained", "not_started"]),
        }),
      ).check(Schema.isMaxLength(32)),
    }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(3)),
});
export type MissionView = typeof MissionView.Type;
