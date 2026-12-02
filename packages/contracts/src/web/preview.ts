import { Schema } from "effect";
import { IssueId } from "../identities.ts";

export const PreviewQuery = Schema.Struct({ issue_id: IssueId });
export const PreviewOrigin = Schema.String.check(
  Schema.isPattern(
    /^http:\/\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(?:abra\.)?localhost:[1-9][0-9]{0,4}$/,
  ),
);
export const PreviewStatus = Schema.Struct({
  state: Schema.Literals(["configured", "unconfigured", "inactive", "unavailable"]),
  message: Schema.String,
  url: Schema.optional(PreviewOrigin),
});
