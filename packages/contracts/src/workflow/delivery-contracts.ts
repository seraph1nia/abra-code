import { Schema } from "effect";
import { Count, NonEmpty } from "../primitives.ts";
import {
  Commit,
  ExecutionId,
  Timestamp,
  ObligationKey,
  FormId,
  Fingerprint,
} from "../identities.ts";
export const FinishingOutcomeSchema = Schema.Struct({
  consumed: Count,
  automatic_remaining: Count.check(Schema.isLessThanOrEqualTo(2)),
  synchronization: Schema.optional(
    Schema.Struct({
      stage: NonEmpty,
      input: Fingerprint,
      published: Commit,
      intended_commit: Schema.optional(Commit),
    }),
  ),
  questions: Schema.Array(
    Schema.Struct({
      key: ObligationKey,
      owner: Schema.Literal("user"),
      question: NonEmpty,
      routing: Schema.Literals(["undelivered", "pending", "answered", "deferred", "superseded"]),
      form_id: Schema.optional(FormId),
      age_ms: Count,
      choices: Schema.Array(NonEmpty),
    }),
  ),
});

export const DeliveryOutcomeSchema = Schema.Struct({
  execution_id: ExecutionId,
  generation: Count,
  delivered_commit: Schema.optional(Commit),
  pr_screenshot_warning: Schema.optional(Schema.String),
  observed_at: Count,
  finishing: Schema.optional(FinishingOutcomeSchema),
  approval: Schema.Struct({
    kind: Schema.Literals(["plan", "merge"]),
    form_id: Schema.optional(FormId),
    state: Schema.Literals(["recorded", "pending", "rejected", "not_required", "unavailable"]),
    evidence_at: Schema.optional(Timestamp),
  }),
  delivery: Schema.Struct({
    kind: Schema.Literals(["github-pr", "branch", "report"]),
    state: Schema.Literals(["verified", "waiting", "unconfirmed"]),
    evidence_at: Schema.optional(Timestamp),
  }),
  cleanup: Schema.Struct({
    state: Schema.Literals(["retired", "blocked", "in_progress", "not_started", "unavailable"]),
  }),
  closure: Schema.Literals(["open", "closed", "unavailable"]),
  next_action: NonEmpty,
});
export type DeliveryOutcome = typeof DeliveryOutcomeSchema.Type;
