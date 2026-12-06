import { Schema } from "effect";
import { RepositoryId } from "../identities.ts";
import { PolicySchema } from "../primitives.ts";

export const RepositoryReadinessQuery = Schema.Struct({
  repository_id: RepositoryId,
  workflow: PolicySchema,
});

export const ReadinessFact = Schema.Struct({
  status: Schema.Literals(["blocked", "unavailable", "waiting"]),
  prerequisite: Schema.String,
  consequence: Schema.String,
  owner: Schema.String,
  next_action: Schema.String,
});

export const RepositoryReadiness = Schema.Struct({
  ...RepositoryReadinessQuery.fields,
  facts: Schema.Array(ReadinessFact),
});
