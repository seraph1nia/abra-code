import { Rpc } from "@opencode/schema/rpc";
import { Schema } from "effect";
import { Commit, ContentHash, GitTree, RelativePath, SafeRelativePath } from "../identities.ts";
import { CommandArgs, Count, Positive } from "../primitives.ts";
import { BoundSchema, SchemaName } from "../openspec/schema-contracts.ts";
import { ActorSpec } from "../openspec/progress.ts";
import { WorkerAssignment, WorkerReport } from "./worker-report.ts";

const assignment = WorkerAssignment;
const scoped = { assignment, base: Commit };
const bundle = Schema.String.check(Schema.isMaxLength(89478488));
export const Candidate = Schema.Struct({ ...scoped, head: Commit, data: bundle });
export const SubmittedCandidate = Schema.Struct({
  ...Candidate.fields,
  spec: ActorSpec,
  implementation: Commit,
  archive: RelativePath,
});
export const PlanPatch = Schema.Struct({
  before: GitTree,
  after: GitTree,
  patch: Schema.String.check(Schema.isMaxLength(4 * 1024 * 1024)),
});
export const CommandRequest = Schema.Struct({
  assignment,
  head: Commit,
  index: Count,
  argv: CommandArgs,
  deadline_ms: Positive,
  max_output_bytes: Schema.optional(Positive),
  env: Schema.optional(Schema.Record(Schema.String, Schema.String)),
});
export const CommandResult = Schema.Struct({
  exit: Schema.Int,
  output: Schema.String.check(Schema.isMaxLength(8192)),
  timed_out: Schema.Boolean,
  overflow: Schema.Boolean,
  mutated: Schema.Boolean,
});
export const CommandReceipt = Schema.Union([
  Schema.Struct({ state: Schema.Literal("complete"), result: CommandResult }),
  Schema.Struct({ state: Schema.Literals(["running", "uncertain"]), result: Schema.Null }),
]);
export const SpecCheckpointRequest = Schema.Struct({
  ...scoped,
  action: Schema.Literals(["initialize", "plan", "submit"]),
  schema: Schema.optional(SchemaName),
  binding: Schema.optional(BoundSchema),
});
/** Retained workers use this untagged union. Request action determines the internal result. */
export const SpecCheckpointResult = Schema.Union([ActorSpec, SubmittedCandidate]);
export type SpecCheckpointInput = typeof SpecCheckpointRequest.Type;
export type SpecCheckpointOutput = typeof SpecCheckpointResult.Type;
export const ReviewInventory = Schema.Struct({
  schema_version: Schema.Literal("1"),
  reviewable_files: Schema.Array(Schema.Struct({ path: RelativePath })),
  excluded_files: Schema.Array(
    Schema.Struct({ path: RelativePath, exclude_reason: Schema.String }),
  ),
});
export const ReviewRules = Schema.Struct({
  schema_version: Schema.Literal("1"),
  groups: Schema.Array(Schema.Struct({ files: Schema.Array(RelativePath), rule: Schema.String })),
});
const wire = <S extends Schema.Codec<unknown, unknown>>(schema: S) =>
  Schema.toStandardSchemaV1(schema, { parseOptions: { onExcessProperty: "error" } });
const method = <I extends Schema.Codec<unknown, unknown>, O extends Schema.Codec<unknown, unknown>>(
  input: I,
  output: O,
) => ({ input: wire(input), output: wire(output) });
export const workerChannel = Rpc.define({
  id: "abra-sandbox-worker",
  methods: {
    bind: method(
      Schema.Union([assignment, Schema.Struct({ assignment, previous: assignment })]),
      assignment,
    ),
    poll: method(assignment, Schema.Struct({ report: Schema.NullOr(WorkerReport) })),
    answer: method(
      Schema.Struct({ assignment, id: ContentHash, response: Schema.Json }),
      Schema.Struct({ id: ContentHash }),
    ),
    specCheckpoint: method(SpecCheckpointRequest, SpecCheckpointResult),
    reviewGuidance: method(
      Schema.Struct({
        ...scoped,
        head: Commit,
        paths: Schema.optional(Schema.Array(SafeRelativePath).check(Schema.isMaxLength(32))),
      }),
      Schema.Union([ReviewInventory, ReviewRules]),
    ),
    check: method(CommandRequest, CommandReceipt),
    source: method(
      Schema.Struct({ ...scoped, data: bundle, previous: Schema.optional(Commit) }),
      Schema.Struct({ base: Commit }),
    ),
    initializeProject: method(Schema.Struct(scoped), Candidate),
    workspace: method(
      Schema.Struct({
        ...scoped,
        expected: Schema.optional(GitTree),
        check_index: Schema.optional(Schema.Literal(true)),
      }),
      Schema.Struct({ tree: GitTree, clean: Schema.optional(Schema.Boolean) }),
    ),
    plan: method(Schema.Struct({ assignment, before: GitTree, head: Commit }), PlanPatch),
    candidate: method(Schema.Struct(scoped), Candidate),
    capture: method(
      WorkerReport,
      Schema.Struct({ data: Schema.String.check(Schema.isMaxLength(2796204)) }),
    ),
    inventory: method(
      Schema.Struct({}),
      Schema.Struct({
        tools: Schema.Array(Schema.String),
        guard_version: Schema.optional(Schema.Literal(2)),
      }),
    ),
  },
  events: {
    pending: { schema: wire(Schema.Struct({ session_id: assignment.fields.session_id })) },
  },
});
