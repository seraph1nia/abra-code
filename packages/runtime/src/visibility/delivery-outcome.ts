import { planConflictOnStartedWork, targetReceipts } from "../workflow/approval-receipts.ts";
import { Clock, Effect, Schema } from "effect";
import { Count, NonEmpty } from "@abracode/contracts/primitives";
import { IssueId, timestampAt } from "@abracode/contracts/identities";
import { type Execution, type Issue, CrewError } from "../domain.ts";
import { OperationIntentSchema } from "@abracode/contracts/workflow/operation-contracts";
import { ExecutionBusy } from "../workflow/operations.ts";
import { type Queries } from "../workflow/queries.ts";
import {
  DeliveryOutcomeSchema,
  type DeliveryOutcome,
} from "@abracode/contracts/workflow/delivery-contracts";
export {
  FinishingOutcomeSchema,
  DeliveryOutcomeSchema,
  type DeliveryOutcome,
} from "@abracode/contracts/workflow/delivery-contracts";

/** A presentation of committed evidence, never authority to approve or retire. */
export function deliveryOutcome(
  e: Execution,
  status: Issue["status"] | undefined,
  at: number,
): DeliveryOutcome {
  const kind =
    planConflictOnStartedWork(e) || e.workflow_policy === "research-only" || !e.delivered_commit
      ? "plan"
      : "merge";
  const receipts = targetReceipts(e, kind);
  const approval = receipts.current.at(-1);
  const required = kind === "plan" ? e.plan_approval_required : e.merge_approval_required;
  const report = e.workflow_policy === "research-only";
  const verified = report
    ? !!e.report_receipt && e.report_receipt.scope_fingerprint === e.scope?.fingerprint
    : !!e.delivery_receipt &&
      !!e.delivered_commit &&
      (e.delivery_receipt.source_commit ?? e.delivery_receipt.commit) === e.delivered_commit;
  const unsafe = !!e.error_or_recovery_reason || e.current_phase === "recovery_required";
  const blocked = unsafe && (e.current_phase === "cleaning" || e.resume_phase === "cleaning");
  const retired = e.retirement?.actors === "confirmed";
  const last = e.finishing?.synchronization?.at(-1);
  const questions = (e.decisions ?? [])
    .filter(
      (d) =>
        d.finishing_target &&
        d.generation === e.control_generation &&
        (d.status === "open" ||
          (d.key === e.finishing?.current_question && d.status === "answered")),
    )
    .map((d) => {
      const route = e.finishing?.routing?.find(
        (r) => r.key === d.key && r.generation === d.generation,
      );
      return {
        key: d.key,
        owner: "user" as const,
        question: d.question,
        routing: route?.status ?? ("undelivered" as const),
        form_id: d.form_id,
        age_ms: Math.max(0, at - (route?.observed_at ?? d.opened_at)),
        choices: ["authorize", "reject", "defer"],
      };
    });
  return {
    execution_id: e.execution_id,
    generation: e.control_generation,
    delivered_commit: e.delivered_commit,
    observed_at: at,
    finishing: e.finishing
      ? {
          consumed: e.finishing.synchronization?.length ?? 0,
          automatic_remaining: Math.max(0, 2 - (e.finishing.synchronization?.length ?? 0)),
          synchronization: last
            ? {
                stage: last.stage,
                input: last.input,
                published: last.published,
                intended_commit: last.intended_commit,
              }
            : undefined,
          questions,
        }
      : undefined,
    approval: {
      kind,
      form_id:
        approval?.delivered_at &&
        !approval.authorized_at &&
        !approval.rejected_at &&
        !approval.conflicting_native_answer
          ? approval.form_id
          : undefined,
      state: approval?.authorized_at
        ? "recorded"
        : approval?.rejected_at
          ? "rejected"
          : required === false
            ? "not_required"
            : approval?.delivered_at && !approval.conflicting_native_answer
              ? "pending"
              : "unavailable",
      evidence_at: approval?.authorized_at ?? approval?.rejected_at,
    },
    delivery: {
      kind: report ? "report" : e.delivery_policy,
      state: verified ? "verified" : e.delivery_wait ? "waiting" : "unconfirmed",
      evidence_at: verified && !report ? e.delivery_receipt?.at : undefined,
    },
    cleanup: {
      state: retired
        ? "retired"
        : blocked
          ? "blocked"
          : unsafe
            ? "unavailable"
            : e.current_phase === "cleaning"
              ? "in_progress"
              : "not_started",
    },
    closure: status === undefined ? "unavailable" : status === "closed" ? "closed" : "open",
    pr_screenshot_warning: e.pr_screenshot_warning,
    next_action:
      receipts.conflict && !approval
        ? "The saved response and native answer disagree. Ask Abra to request a fresh approval for this revision."
        : unsafe
          ? "Inspect abra_work_status and the recovery runbook; preserve resources."
          : e.stop_status || e.current_phase === "interrupted"
            ? "Work is paused or stopping. Observe status; resume only through an explicitly authorized controller action."
            : questions.length
              ? questions.some((q) => q.routing === "undelivered")
                ? "A required finishing form is undelivered. Restore the retained Abra session and collect its exact-action decision; files remain preserved."
                : questions.some((q) => q.routing === "pending")
                  ? "Answer the current finishing form in Abra. Matching dispositions resume eligible work automatically; preservation still requires fresh absence inspection."
                  : questions.some((q) => q.routing === "deferred")
                    ? "Finishing is deferred. Reconsider the current decision in Abra when ready; retained files remain preserved."
                    : "The finishing answer is recorded. Preserve selected items outside the worktree when requested; automatic inspection resumes eligible work. Follow-on work requires separate authorization."
              : blocked
                ? "Restore the authenticated AX connection and retry Task retirement."
                : retired && status === "closed"
                  ? "No action required."
                  : "Observe abra_work_status again; automatic reconciliation continues eligible authorized work. Pending human forms must still be answered.",
  };
}

export const OperationInProgressSchema = Schema.Struct({
  category: Schema.Literal("operation_in_progress"),
  issue_id: IssueId,
  requested_action: Schema.Literals(["approve", "finish"]),
  performed: Schema.Literal(false),
  observed_at: Count,
  operation: Schema.optional(OperationIntentSchema),
  outcome: Schema.optional(DeliveryOutcomeSchema),
  next_action: NonEmpty,
});

type Reads = Pick<Queries, "execution" | "issue">;
export const observeDeliveryOutcome = (reads: Reads, e: Execution) =>
  Effect.gen(function* () {
    const issue = yield* reads.issue(e.issue_id).pipe(Effect.orElseSucceed(() => undefined));
    return deliveryOutcome(e, issue?.status, yield* Clock.currentTimeMillis);
  });

/** The action stays controller-owned; only acquisition contention is an unexecuted observation. */
export function deliveryAction<A extends Execution | { execution: Execution }>(
  reads: Reads,
  id: IssueId,
  action: "approve" | "finish",
  body: Effect.Effect<A, CrewError>,
) {
  return body.pipe(
    Effect.flatMap((result) =>
      observeDeliveryOutcome(reads, "execution" in result ? result.execution : result).pipe(
        Effect.map((outcome) => ({ ...result, outcome })),
      ),
    ),
    Effect.catchIf(
      (error) => error instanceof ExecutionBusy && error.issue_id === id,
      () =>
        Effect.gen(function* () {
          const e = yield* reads.execution(id).pipe(
            Effect.timeout("2 seconds"),
            Effect.orElseSucceed(() => undefined),
          );
          const outcome = e
            ? yield* observeDeliveryOutcome(reads, e).pipe(
                Effect.timeout("2 seconds"),
                Effect.orElseSucceed(() => undefined),
              )
            : undefined;
          return {
            category: "operation_in_progress" as const,
            issue_id: id,
            requested_action: action,
            performed: false as const,
            observed_at: yield* Clock.currentTimeMillis,
            operation: e?.operation,
            outcome,
            next_action:
              "Observe abra_work_status again. This request did not run or queue. Recollect approval only if its matching receipt is still missing; an external delivery result may still be unconfirmed.",
          };
        }),
    ),
  );
}

/** Safe plain text for native views; paths remain quoted data, including control characters. */
export function deliveryOutcomeLines(outcome: DeliveryOutcome): string[] {
  const c = outcome.cleanup;
  return [
    `Approval (${outcome.approval.kind}): ${outcome.approval.state}`,
    `Delivery (${outcome.delivery.kind}): ${outcome.delivery.state}`,
    `Cleanup: ${c.state} · Issue: ${outcome.closure}`,
    `Observed: ${timestampAt(outcome.observed_at)} (receipt evidence may be older)`,
    ...(outcome.finishing
      ? [
          `Synchronization allowance: ${outcome.finishing.consumed} consumed · ${outcome.finishing.automatic_remaining} automatic remaining`,
          ...(outcome.finishing.synchronization
            ? [
                `Synchronization: ${outcome.finishing.synchronization.stage} · last publication ${outcome.finishing.synchronization.published}`,
              ]
            : []),
          ...outcome.finishing.questions.map(
            (q) =>
              `Finishing question (${q.owner}, ${q.routing}, age ${q.age_ms} ms): ${q.question} · Choices: ${q.choices.join(", ")}`,
          ),
        ]
      : []),
    outcome.next_action,
  ];
}
