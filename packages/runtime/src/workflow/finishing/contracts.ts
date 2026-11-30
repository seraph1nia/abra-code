import { sha256Json } from "../../digest.ts";
import { PlanningAdoptionTargetSchema } from "../planning-contracts.ts";
import { Schema } from "effect";
import { Count, NonEmpty, Positive, ApprovalSchema } from "@abracode/contracts/primitives";
import {
  Commit,
  Fingerprint,
  FormId,
  GitTree,
  MessageId,
  ObligationKey,
  OperationId,
  PullRequestUrl,
  SessionId,
  Timestamp,
  RelativePath,
  ChangeName,
} from "@abracode/contracts/identities";
import { type ManagedExecution } from "../../domain.ts";

const identity = { schema_version: Schema.Literal(1), generation: Count };
export const FinishingTargetSchema = PlanningAdoptionTargetSchema;

export const FinishingRoutingSchema = Schema.Struct({
  ...identity,
  key: ObligationKey,
  status: Schema.Literals(["undelivered", "pending", "answered", "deferred", "superseded"]),
  attempts: Count.check(Schema.isLessThanOrEqualTo(8)),
  next_check_at: Count,
  form_id: Schema.optional(FormId),
  session_id: Schema.optional(SessionId),
  prompt_id: Schema.optional(MessageId),
  observed_at: Count,
  reason: Schema.optional(NonEmpty.check(Schema.isMaxLength(8192))),
}).check(
  Schema.makeFilter(
    (r) =>
      r.status !== "pending" ||
      !!(r.form_id && r.session_id) ||
      "Pending routing requires its native form and session",
  ),
);

export const PublicationDestinationSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("initial"), pr: Schema.optional(PullRequestUrl) }),
  Schema.Struct({
    kind: Schema.Literals(["provisional", "correction", "synchronization"]),
    predecessor: Commit,
    pr: Schema.optional(PullRequestUrl),
  }),
]);
export type PublicationDestination = typeof PublicationDestinationSchema.Type;

export const PublicationBindingSchema = Schema.Struct({
  ...identity,
  operation_id: OperationId,
  verification: Fingerprint,
  review: Fingerprint,
  review_session: SessionId,
  destination: Schema.optional(PublicationDestinationSchema),
  archived_tree: GitTree,
  commit: Commit,
  pr: Schema.optional(PullRequestUrl),
  at: Timestamp,
}).check(
  Schema.makeFilter(
    (p) => p.verification === p.review || "Publication requires matching verification and Review",
  ),
);

export const SynchronizationAttemptSchema = Schema.Struct({
  ...identity,
  operation_id: OperationId,
  ordinal: Positive,
  input: Fingerprint,
  input_tree: GitTree,
  head: Commit,
  published: Commit,
  plan: Fingerprint,
  pr: Schema.optional(PullRequestUrl),
  attribution: Schema.Literals(["authorized_work", "native_adoption"]),
  adoption_key: Schema.optional(ObligationKey),
  additional_authorization: Schema.optional(ObligationKey),
  stage: Schema.Literals([
    "admitted",
    "planning",
    "verifying",
    "reviewing",
    "publishing",
    "published",
    "failed",
  ]),
  review_session: Schema.optional(SessionId),
  review_prompt: Schema.optional(MessageId),
  intended_commit: Schema.optional(Commit),
  publication_tree: Schema.optional(GitTree),
  admitted_at: Timestamp,
  prior_change: ChangeName,
  prior_archive: Schema.optional(RelativePath),
  prior_tree: Schema.optional(GitTree),
  planning_base_tree: Schema.optional(GitTree),
  prior_approvals: Schema.Array(ApprovalSchema),
  worker_sessions: Schema.Array(
    Schema.Struct({
      id: SessionId,
      role: Schema.Literals(["explore", "apply", "review", "research"]),
    }),
  ).check(Schema.isMaxLength(4)),
}).check(
  Schema.makeFilter((a) =>
    a.attribution === "native_adoption" && !a.adoption_key
      ? "Native adoption requires its decision receipt"
      : a.ordinal > 2 && !a.additional_authorization
        ? "Additional synchronization requires exact-content authorization"
        : a.stage === "published" && !a.intended_commit
          ? "Published attempt requires its intended commit"
          : true,
  ),
);
export const FinishingSchema = Schema.Struct({
  schema_version: Schema.Literal(1),
  current_question: Schema.optional(ObligationKey),
  completion_notice: Schema.optional(
    Schema.Struct({
      message_id: MessageId,
      session_id: Schema.optional(SessionId),
      status: Schema.Literals(["pending", "delivered"]),
      attempts: Count.check(Schema.isLessThanOrEqualTo(8)),
      next_check_at: Count,
      reason: Schema.optional(NonEmpty.check(Schema.isMaxLength(8192))),
    }),
  ),
  attribution: Schema.optional(
    Schema.Struct({
      ...identity,
      fingerprint: Fingerprint,
      head: Commit,
      session_id: SessionId,
      prompt_id: MessageId,
      at: Timestamp,
    }),
  ),
  synchronization: Schema.optional(
    Schema.Array(SynchronizationAttemptSchema).check(Schema.isMaxLength(256)),
  ),
  publication: Schema.optional(PublicationBindingSchema),
  routing: Schema.optional(Schema.Array(FinishingRoutingSchema).check(Schema.isMaxLength(256))),
}).check(
  Schema.makeFilter((f) => {
    const attempts = f.synchronization ?? [];
    if (attempts.some((a, i) => a.ordinal !== i + 1))
      return "Synchronization ordinals must preserve consumed history";
    const keys = attempts.flatMap((a) =>
      a.additional_authorization ? [a.additional_authorization] : [],
    );
    if (new Set(keys).size !== keys.length) return "An additional-attempt receipt is single use";
    return true;
  }),
);
export type FinishingTarget = typeof FinishingTargetSchema.Type;
export const finishingTargetFingerprint = (target: FinishingTarget) => sha256Json(target);

export const FinishingAnswerSchema = Schema.Struct({
  action: Schema.Literals(["authorize", "defer", "reject"]),
});
export type FinishingAnswer = typeof FinishingAnswerSchema.Type;

/** Historical generations remain readable; future evidence cannot grant current authority. */
export const validFinishingGenerations = (e: {
  control_generation: number;
  finishing?: typeof FinishingSchema.Type;
  decisions?: readonly { generation: number; finishing_target?: FinishingTarget }[];
}) => {
  const f = e.finishing;
  const evidence = [
    ...(f?.attribution ? [f.attribution] : []),
    ...(f?.synchronization ?? []),
    ...(f?.routing ?? []),
    ...(f?.publication ? [f.publication] : []),
  ];
  if (evidence.some((item) => item.generation > e.control_generation))
    return "Finishing evidence cannot reference a future control generation";
  if (
    e.decisions?.some((d) => d.finishing_target && d.finishing_target.generation !== d.generation)
  )
    return "Finishing target must match its decision generation";
  return true;
};

/** Repair rounds may follow one another without an intervening publication. */
export function publicationDestination(e: ManagedExecution): PublicationDestination {
  const sync = e.finishing?.synchronization?.at(-1);
  if (sync?.stage === "publishing")
    return { kind: "synchronization", predecessor: sync.published, pr: sync.pr };
  const pr = e.pull_request_reference ?? e.finishing?.publication?.pr;
  const round = e.rounds?.findLast((entry) => entry.prior_delivered_commit);
  if (round?.prior_delivered_commit)
    return {
      kind: "correction",
      predecessor: round.prior_delivered_commit,
      pr: pr ?? round.pull_request_reference,
    };
  if (e.provisional)
    return { kind: "provisional", predecessor: e.provisional.head, pr: pr ?? e.provisional.pr };
  return { kind: "initial", pr };
}
