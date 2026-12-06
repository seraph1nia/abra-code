import { Rpc } from "@opencode/schema/rpc";
import { Schema } from "effect";
import {
  ActorUid,
  CampaignId,
  Commit,
  ContentHash,
  Identifier,
  OperationId,
  RepositoryId,
} from "../identities.ts";
import { Count } from "../primitives.ts";
import { CommandRequest, CommandReceipt } from "./worker-channel.ts";

/** Composite verification is owned by a campaign operation, never an issue actor. */
export const CampaignCheckIdentity = Schema.Struct({
  kind: Schema.Literal("campaign-check"),
  campaign_id: CampaignId,
  stage: Identifier,
  operation_id: OperationId,
  generation: Count,
  actor_uid: ActorUid,
  input_hash: ContentHash,
  head: Commit,
});
export type CampaignCheckIdentity = typeof CampaignCheckIdentity.Type;
export const CampaignBase = Schema.Struct({
  campaign_id: CampaignId,
  member_key: Identifier,
  checkpoint: Identifier,
  repository_id: RepositoryId,
  head: Commit,
  ref: Schema.NonEmptyString,
  checkpoint_hash: ContentHash,
});
export const CampaignCommand = Schema.Struct({
  identity: CampaignCheckIdentity,
  head: Commit,
  index: CommandRequest.fields.index,
  argv: CommandRequest.fields.argv,
  deadline_ms: CommandRequest.fields.deadline_ms,
  max_output_bytes: CommandRequest.fields.max_output_bytes,
});
const method = <I extends Schema.Codec<unknown, unknown>, O extends Schema.Codec<unknown, unknown>>(
  input: I,
  output: O,
) => ({
  input: Schema.toStandardSchemaV1(input, { parseOptions: { onExcessProperty: "error" } }),
  output: Schema.toStandardSchemaV1(output, { parseOptions: { onExcessProperty: "error" } }),
});
export const campaignCheckChannel = Rpc.define({
  id: "abra-campaign-check",
  methods: {
    bind: method(CampaignCheckIdentity, CampaignCheckIdentity),
    source: method(
      Schema.Struct({
        identity: CampaignCheckIdentity,
        data: Schema.String.check(Schema.isMaxLength(89478488)),
      }),
      Schema.Struct({ head: Commit }),
    ),
    check: method(CampaignCommand, CommandReceipt),
    inventory: method(Schema.Struct({}), Schema.Struct({ version: Schema.Literal(1) })),
  },
  events: {},
});
