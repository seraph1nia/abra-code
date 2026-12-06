import { Schema } from "effect";
import { Timestamp, WebSubmissionId } from "../identities.ts";
import { Count, Positive, exactParseOptions } from "../primitives.ts";

export const Absence = Schema.Struct({
  id: Positive,
  started_at: Timestamp,
  ended_at: Schema.optionalKey(Timestamp),
});
export const Presence = Schema.Struct({
  revision: Count,
  interval: Schema.optionalKey(Absence),
});
export const PresenceChange = Schema.Struct({
  expected_revision: Count,
  action: Schema.Literals(["away", "return"]),
  request_id: WebSubmissionId,
}).annotate(exactParseOptions);
export const PresenceResult = Schema.Struct({
  state: Presence,
  result: Schema.Literals(["applied", "replayed", "stale"]),
  original: Schema.optionalKey(Presence),
});
