import { candidateFingerprint } from "../../sandbox/objects.ts";
import { WorkflowError } from "../../errors.ts";
import type { IssueId, FindingId, FindingRevisionId } from "@abracode/contracts/identities";
import {
  retainedFinding,
  type FeedbackPage,
} from "@abracode/contracts/workflow/feedback-contracts";
import { Effect } from "effect";
import { CrewError } from "../../domain.ts";
import type { Records } from "../../storage/store.ts";
export const feedbackPage = (
  records: Records,
  id: IssueId,
  page = 0,
  finding_id?: FindingId,
  revision?: FindingRevisionId,
): Effect.Effect<FeedbackPage, CrewError> =>
  Effect.gen(function* () {
    if (!(Number.isSafeInteger(page) && page >= 0))
      return yield* new WorkflowError(
        "FEEDBACK_PAGE",
        "Feedback page must be a nonnegative integer",
      );
    const e = yield* records.execution(id);
    if (!e)
      return yield* new WorkflowError(
        "EXECUTION_MISSING",
        "No retained execution for feedback history",
      );
    const f = e.feedback,
      offset = page * 20;
    const exact =
      finding_id && revision ? retainedFinding(f, { id: finding_id, revision }) : undefined;
    if (finding_id !== undefined || revision !== undefined)
      if (!exact)
        return yield* new WorkflowError(
          "INVALID_SELECTION",
          "The requested finding revision is unavailable for this task",
        );
    return {
      issue_id: id,
      generation: e.control_generation,
      head: e.delivered_commit,
      page,
      page_size: 20 as const,
      checks: e.sandbox_checks && {
        head: e.sandbox_checks.head,
        actor_uid: e.sandbox_checks.actor_uid,
        passed:
          !!e.verification_receipt &&
          e.sandbox_checks.head === e.sandbox_actor?.candidate?.head &&
          e.verification_receipt.fingerprint === candidateFingerprint(e.sandbox_checks.head),
        results: e.sandbox_checks.results.map((r) => ({
          command: r.command,
          exit: r.exit,
          passed: r.exit === 0 && !r.timed_out && !r.overflow && !r.mutated,
        })),
      },
      review:
        e.review_receipt?.head && e.review_receipt.actor_uid
          ? {
              head: e.review_receipt.head,
              actor_uid: e.review_receipt.actor_uid,
              session_id: e.review_receipt.session_id,
              passed: e.review_receipt.passed,
              findings: e.review_receipt.findings,
            }
          : undefined,
      observation: f
        ? {
            head: f.head,
            pr: f.pr,
            target: f.target,
            observed_at: f.observed_at,
            next_check_at: f.next_check_at,
            complete: f.complete,
            error: f.error,
          }
        : undefined,
      findings: exact
        ? f?.findings.includes(exact)
          ? [exact]
          : []
        : (f?.findings.slice(offset, offset + 20) ?? []),
      history: exact
        ? f?.history.includes(exact)
          ? [exact]
          : []
        : (f?.history.slice(offset, offset + 20) ?? []),
      actions: f?.actions.slice(offset, offset + 20) ?? [],
      finding_total: f?.findings.length ?? 0,
      history_total: f?.history.length ?? 0,
      action_total: f?.actions.length ?? 0,
    };
  });
