import { Schema } from "effect";
import { Count } from "../primitives.ts";
import { IssueId, RepositoryId, RequestId } from "../identities.ts";

const WordingHash = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/u));
export const IdeaReference = Schema.Struct({
  name: Schema.String.check(Schema.isPattern(/^ideas\/[a-f0-9-]{36}$/u)),
  wording_hash: WordingHash,
});
export type IdeaReference = typeof IdeaReference.Type;
const day = Schema.String.check(Schema.isPattern(/^\d{4}-\d\d-\d\d$/u));
export const ThoughtQuery = Schema.Struct({
  text: Schema.optional(Schema.String.check(Schema.isMaxLength(512))),
  tag: Schema.optional(Schema.String.check(Schema.isMaxLength(256))),
  from: Schema.optional(day),
  until: Schema.optional(day),
  cursor: Schema.optional(Schema.NonEmptyString.check(Schema.isMaxLength(4096))),
});
export type ThoughtQuery = typeof ThoughtQuery.Type;
export const ThoughtSummary = Schema.Struct({
  reference: IdeaReference,
  snippet: Schema.String,
  tags: Schema.Array(Schema.String),
  created_at: Schema.String,
  updated_at: Schema.String,
});
export const ThoughtDetail = Schema.Struct({
  ...ThoughtSummary.fields,
  content: Schema.String,
});
export const ThoughtPage = Schema.Struct({
  entries: Schema.Array(ThoughtSummary),
  next_cursor: Schema.optional(Schema.String),
});
export const ThoughtSave = Schema.Struct({ request_id: RequestId, content: Schema.NonEmptyString });
export const ThoughtSource = Schema.Struct({
  reference: IdeaReference,
  excerpt: Schema.NonEmptyString.check(Schema.isMaxLength(8192)),
});

export const ThoughtWorkQuery = Schema.Struct({
  ...IdeaReference.fields,
  offset: Schema.optional(Count),
});
export const ThoughtWorkRow = Schema.Struct({
  id: IssueId,
  title: Schema.String,
  repository_id: RepositoryId,
  wording_hash: WordingHash,
});
export const ThoughtWorkPage = Schema.Struct({
  entries: Schema.Array(ThoughtWorkRow),
  next_offset: Schema.optional(Count),
});
