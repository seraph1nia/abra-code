import { BoundSchema } from "@abracode/contracts/openspec/schema-contracts";
import { Schema } from "effect";
import { Count, NonEmpty } from "@abracode/contracts/primitives";
import {
  ChangeName,
  ArtifactId,
  RelativePath,
  SpecSchemaName,
  TaskId,
} from "@abracode/contracts/identities";
export const SpecArtifactSchema = Schema.Struct({
  id: ArtifactId,
  status: Schema.Literals(["done", "ready", "blocked", "skipped"]),
  outputPath: RelativePath,
  requires: Schema.optional(Schema.Array(ArtifactId)),
});
export const SpecStatusSchema = Schema.Struct({
  changeName: ChangeName,
  schemaName: SpecSchemaName,
  isPlanningComplete: Schema.Boolean,
  isComplete: Schema.Boolean,
  artifacts: Schema.Array(SpecArtifactSchema),
  applyRequires: Schema.Array(ArtifactId),
  nextSteps: Schema.optional(Schema.Array(Schema.String)),
  actionContext: Schema.optional(Schema.Struct({ mode: NonEmpty })),
});
export const ProgressSchema = Schema.Struct({
  total: Count,
  complete: Count,
  remaining: Count,
}).check(
  Schema.makeFilter((p) => p.total === p.complete + p.remaining || "Task counts must agree"),
);
export const ApplyStatusSchema = Schema.Struct({
  state: Schema.Literals(["blocked", "ready", "all_done"]),
  taskTrackingConfigured: Schema.Boolean,
  progress: ProgressSchema,
  tasks: Schema.Array(
    Schema.Struct({
      id: TaskId,
      done: Schema.Boolean,
      description: Schema.optional(Schema.String),
      sourcePath: Schema.optional(Schema.String),
      line: Schema.optional(Count),
    }),
  ),
  contextFiles: Schema.optional(Schema.Record(Schema.String, Schema.Array(Schema.String))),
  instruction: Schema.optional(Schema.String),
  context: Schema.optional(Schema.String),
  operationGuidance: Schema.optional(Schema.Array(Schema.String)),
}).check(
  Schema.makeFilter(
    (a) =>
      a.state !== "all_done" ||
      (a.taskTrackingConfigured && a.progress.remaining === 0) ||
      "Completed apply requires completed tracking",
  ),
);
export const ValidationSchema = Schema.Struct({
  items: Schema.Array(Schema.Struct({ valid: Schema.Boolean })),
  summary: Schema.Struct({ totals: Schema.Struct({ failed: Count, passed: Count }) }),
});
export const ActorSpec = Schema.Struct({
  binding: BoundSchema,
  status: SpecStatusSchema,
  apply: ApplyStatusSchema,
  validation: Schema.optional(ValidationSchema),
});
