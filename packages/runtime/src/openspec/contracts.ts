import { Schema } from "effect";
import { NonEmpty } from "@abracode/contracts/primitives";
import {
  ArtifactId,
  ChangeName,
  RelativePath,
  SpecSchemaName,
} from "@abracode/contracts/identities";
import type { SpecStatusSchema, ApplyStatusSchema } from "@abracode/contracts/openspec/progress";
export * from "@abracode/contracts/openspec/progress";
export const CreatedSchema = Schema.Struct({
  change: Schema.Struct({
    id: ChangeName,
    path: NonEmpty,
    metadataPath: NonEmpty,
    schema: SpecSchemaName,
  }),
});
export const InstructionsSchema = Schema.Struct({
  artifactId: ArtifactId,
  changeName: ChangeName,
  schemaName: SpecSchemaName,
  changeDir: NonEmpty,
  outputPath: RelativePath,
  resolvedOutputPath: NonEmpty,
  description: Schema.String,
  instruction: Schema.String,
  template: Schema.String,
  context: Schema.optional(Schema.String),
  rules: Schema.optional(Schema.Array(Schema.String)),
  dependencies: Schema.Array(
    Schema.Struct({
      id: ArtifactId,
      done: Schema.Boolean,
      path: NonEmpty,
      description: Schema.String,
    }),
  ),
  unlocks: Schema.Array(ArtifactId),
  skipped: Schema.optional(Schema.Boolean),
  warning: Schema.optional(Schema.String),
});
export const ArchiveSchema = Schema.Struct({
  archive: Schema.Struct({
    change: ChangeName,
    archivedAs: NonEmpty,
    path: NonEmpty,
    specsUpdated: Schema.Boolean,
  }),
});
export const DiscoverySchema = Schema.Array(
  Schema.Struct({ name: SpecSchemaName, artifacts: Schema.Array(ArtifactId), source: NonEmpty }),
);
export type SpecStatus = typeof SpecStatusSchema.Type;
export type ApplyStatus = typeof ApplyStatusSchema.Type;
