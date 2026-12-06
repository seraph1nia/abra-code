import { targetReceipts } from "../approval-receipts.ts";
import { verifiedEvidence, type VerifiedExecution } from "../evidence.ts";
import { submittedContent } from "../../sandbox/objects.ts";
import { WorkflowError } from "../../errors.ts";
import { removeOwnedField } from "../../storage/store.ts";
import { type PRFeedback } from "../pr/supervision.ts";
import { progress } from "../../opencode/progress.ts";
import { Clock, Effect } from "effect";
import { type Execution, type Project } from "../../domain.ts";
import { type Git } from "../../git/repository.ts";
import { type Delivery, type DeliveryAssessment } from "../../git/delivery.ts";
import { type Workspaces } from "../../git/workspaces.ts";
import { type Records } from "../../storage/store.ts";
import { type WorkGraph } from "../../work/graph.ts";
import { type Coordination } from "../coordination.ts";
import { type WorkerSessions } from "../sessions.ts";
import { type Reports } from "../../reporting/reports.ts";
import { type Obligations } from "../obligations.ts";
import { type ExecutionTransitions } from "../transitions.ts";
import { type OperationResult } from "../../git/operation-result.ts";
import { specVerificationPassed } from "@abracode/contracts/workflow/review-contracts";
import { verifiedCandidate, type Finishing } from "./preparation.ts";
import { publicationDestination } from "./contracts.ts";
import { activeSynchronization } from "./synchronization.ts";
import { timestamp } from "@abracode/contracts/identities";
import { SessionMessage } from "@opencode/schema/session-message";
import { MAX_OUTBOX_ATTEMPTS, nextAttemptCount, nextCheckAt } from "../messaging/outbox.ts";
interface Dependencies {
  campaigns?: import("../campaign-guards.ts").CampaignGuards;
  finishing: Finishing;
  feedback: PRFeedback;
  operations: import("../operations.ts").Operations;
  git: Git;
  records: Records;
  delivery: Delivery;
  reports: Reports;
  workspaces: Workspaces;
  coordination: Coordination;
  work: WorkGraph;
  obligations: Obligations;
  sessions: WorkerSessions;
  transitions: ExecutionTransitions;
}
/** Reviewed content proceeds through archival, delivery evidence and safe retirement. */
export class Finalization {
  constructor(private c: Dependencies) {}
  publicationPreflight = (e: Execution) =>
    this.c.campaigns?.beforePublication(e) ??
    (e.campaign_source
      ? Effect.fail(
          new WorkflowError("CAMPAIGN_UNAVAILABLE", "Campaign publication guard is unavailable"),
        )
      : Effect.void);
  publicationObservation = (e: Execution) =>
    this.c.campaigns?.afterPublication(e) ?? Effect.succeed(e);
  recoverFinalization = Effect.fn("Finalization.recoverFinalization")(
    { self: this },
    function* (e: Execution, p: Project) {
      if (e.current_phase !== "recovery_required" || e.stop_status) return undefined;
      const issue = yield* this.c.work.show(e.issue_id);
      if (
        issue.status !== "closed" &&
        (issue.status !== "in_progress" || issue.assignee !== e.execution_id)
      )
        return undefined;
      if (
        e.resume_phase === "awaiting_merge" &&
        e.finishing?.publication?.commit === e.delivered_commit &&
        p.delivery === "github-pr"
      ) {
        const pr = yield* this.c.delivery.inspect(p, e);
        if (
          pr?.state !== "MERGED" ||
          pr.url !== e.pull_request_reference ||
          pr.headRefOid !== e.delivered_commit ||
          pr.baseRefName !== e.target_branch
        )
          return undefined;
        yield* this.c.sessions.idle(e);
        const committed = yield* this.c.transitions.move(e, "awaiting_merge");
        return yield* this.finish(committed, p);
      }
      if (
        e.resume_phase !== "cleaning" ||
        !e.object_directory ||
        !(e.workflow_policy === "research-only" ? e.report_receipt : e.delivery_receipt)
      )
        return undefined;
      const committed = yield* this.c.transitions.move(e, "cleaning");
      return yield* this.cleanup(committed, p);
    },
  );
  /** Adopt an observed exact push postcondition; never replay an uncertain push. */
  recoverPublication = Effect.fn("Finalization.recoverPublication")(
    { self: this },
    function* (e: Execution, p: Project) {
      const attempt = activeSynchronization(e);
      const binding = e.finishing?.publication;
      if (
        e.current_phase !== "recovery_required" ||
        e.resume_phase !== "delivering" ||
        e.stop_status ||
        (attempt ? attempt.stage !== "publishing" : !binding) ||
        !e.object_directory ||
        !e.archived_tree ||
        !e.review_receipt?.passed
      )
        return undefined;
      const issue = yield* this.c.work.show(e.issue_id);
      if (issue.status !== "in_progress" || issue.assignee !== e.execution_id) return undefined;
      yield* this.c.sessions.idle(e);
      yield* this.c.git.validate(p, e);
      yield* this.c.workspaces.preflight(p, e);
      const candidate = yield* submittedContent(this.c.git, e);
      if (candidate.tree !== e.archived_tree) return undefined;
      if (attempt && !attempt.intended_commit) {
        if (attempt.publication_tree !== candidate.tree) return undefined;
        yield* this.c.git.run(e.object_directory, [
          "merge-base",
          "--is-ancestor",
          attempt.published,
          candidate.head,
        ]);
        const committed = yield* this.c.transitions.move(e, "delivering");
        return yield* this.deliver(committed, p);
      }
      if (
        !binding ||
        binding.commit !== candidate.head ||
        (attempt && binding.commit !== attempt.intended_commit) ||
        binding.generation !== e.control_generation ||
        binding.review_session !== e.review_receipt.session_id ||
        binding.archived_tree !== e.archived_tree ||
        binding.verification !== e.verification_receipt?.fingerprint ||
        binding.review !== e.review_receipt.fingerprint
      )
        return undefined;
      const remote = yield* this.c.git.run(p.path, [
        "ls-remote",
        "--heads",
        "origin",
        `refs/heads/${e.branch}`,
      ]);
      if (remote !== `${binding.commit}\trefs/heads/${e.branch}`) return undefined;
      if (p.delivery === "github-pr") {
        const pr = yield* this.c.delivery.inspect(p, e);
        const expected = attempt?.pr ?? binding.pr ?? e.pull_request_reference;
        if (
          (expected && pr?.url !== expected) ||
          (pr &&
            (pr.state === "CLOSED" ||
              pr.headRefOid !== binding.commit ||
              pr.baseRefName !== (e.target_branch ?? p.target_branch)))
        )
          return undefined;
      }
      const committed = yield* this.c.transitions.move(e, "delivering");
      return yield* this.deliver(committed, p);
    },
  );
  notifyCompletion = Effect.fn("Finalization.notifyCompletion")(
    { self: this },
    function* (e: Execution) {
      if (e.current_phase !== "completed") return e;
      const now = yield* Clock.currentTimeMillis;
      const old = e.finishing?.completion_notice;
      if (
        old?.status === "delivered" ||
        (old && (old.next_check_at > now || old.attempts >= MAX_OUTBOX_ATTEMPTS))
      )
        return e;
      const notice = old ?? {
        message_id: SessionMessage.ID.create(),
        session_id: e.supervisor_session_id,
        status: "pending" as const,
        attempts: 0,
        next_check_at: now,
      };
      e = {
        ...e,
        finishing: {
          ...e.finishing,
          schema_version: 1,
          current_question: undefined,
          completion_notice: notice,
        },
      };
      e = yield* this.c.records.saveFinishing(e, ["completion_notice", "current_question"]);
      const result = notice.session_id
        ? yield* Effect.result(
            this.c.sessions.notifyCompletion(notice.session_id, notice.message_id, e.issue_id),
          )
        : undefined;
      e = {
        ...e,
        finishing: {
          ...e.finishing,
          schema_version: 1,
          completion_notice: {
            ...notice,
            status: result?._tag === "Success" ? "delivered" : "pending",
            attempts: nextAttemptCount(notice.attempts),
            next_check_at: nextCheckAt(now, notice.attempts + 1),
            reason:
              result?._tag === "Failure"
                ? result.failure.message.slice(0, 8192)
                : !notice.session_id
                  ? "Retained Abra session unavailable"
                  : undefined,
          },
        },
      };
      return yield* this.c.records.saveFinishing(e, ["completion_notice"]);
    },
  );
  archive = Effect.fn("Finalization.archive")(
    { self: this },
    function* (e: VerifiedExecution<Execution>, p: Project) {
      if (
        e.workflow_policy === "full-openspec" &&
        !specVerificationPassed(e.review_receipt?.spec_verification)
      )
        return yield* new WorkflowError(
          "SPEC_VERIFICATION_REQUIRED",
          "Full-spec archival requires independent specification verification",
        );
      const candidate = yield* verifiedCandidate(this.c.git, e);
      const committed = yield* this.c.transitions.move(e, "delivering", {
        archived_tree: candidate.tree,
      });
      return yield* this.deliver(committed, p);
    },
  );
  deliver = Effect.fn("Finalization.deliver")({ self: this }, function* (e: Execution, p: Project) {
    const submitted = yield* verifiedCandidate(this.c.git, e);
    const evidence = yield* verifiedEvidence(e);
    const directory = evidence.object_directory;
    const archivedTree = e.archived_tree;
    if (!archivedTree || !e.operation)
      return yield* new WorkflowError(
        "ARCHIVE_REQUIRED",
        "Publication needs its archived tree and owned operation",
      );
    const operation = e.operation;
    if (submitted.tree !== e.archived_tree)
      return yield* new WorkflowError(
        "VERIFICATION_STALE",
        "Publication differs from the archived candidate tree",
      );
    if (
      !(e.workflow_policy === "lightweight-fix" ? e.scope : e.archive_path) ||
      !e.review_receipt?.passed
    )
      return yield* new WorkflowError("ARCHIVE_REQUIRED", "Archive/review evidence missing");
    const prior = e.finishing?.publication;
    const bound =
      prior &&
      prior.generation === e.control_generation &&
      prior.archived_tree === e.archived_tree &&
      prior.verification === evidence.verification_receipt.fingerprint &&
      prior.review === evidence.review_receipt.fingerprint &&
      prior.review_session === evidence.review_receipt.session_id
        ? prior
        : undefined;
    if (bound && bound.commit !== submitted.head)
      return yield* new WorkflowError(
        "DELIVERY_CHANGED",
        "Publication belongs to another candidate",
      );
    if (!e.intent) {
      const issue = yield* this.c.work.show(e.issue_id);
      e = { ...e, intent: { title: issue.title, description: issue.description } };
      e = yield* this.c.records.saveOwned(e, ["intent"]);
    }
    const synchronization = activeSynchronization(e);
    if (synchronization && synchronization.stage !== "publishing") {
      e = {
        ...e,
        finishing: {
          ...e.finishing,
          schema_version: 1,
          synchronization: e.finishing?.synchronization?.map((a) =>
            a.ordinal === synchronization.ordinal
              ? { ...a, stage: "publishing", publication_tree: archivedTree }
              : a,
          ),
        },
      };
      e = yield* this.c.records.saveFinishing(e, ["synchronization"]);
    }
    const commit = submitted.head;
    yield* this.c.git.assertCommitTree(directory, commit, archivedTree);
    const destination = bound?.destination ?? publicationDestination(e);
    e = {
      ...e,
      finishing: {
        ...e.finishing,
        schema_version: 1,
        publication: bound
          ? { ...bound, destination }
          : {
              destination,
              schema_version: 1,
              generation: e.control_generation,
              operation_id: operation.id,
              verification: evidence.verification_receipt.fingerprint,
              review: evidence.review_receipt.fingerprint,
              review_session: evidence.review_receipt.session_id,
              archived_tree: archivedTree,
              commit,
              at: yield* timestamp,
            },
        synchronization: e.finishing?.synchronization?.map((a) =>
          a.ordinal === synchronization?.ordinal
            ? { ...a, stage: "publishing", intended_commit: commit }
            : a,
        ),
      },
    };
    e = yield* this.c.records.saveFinishing(e, ["publication", "synchronization"]);
    const result = yield* this.c.delivery.deliver(p, e, {
      beforeSubmit: () =>
        this.c.campaigns?.beforePublication(e) ??
        (e.campaign_source
          ? Effect.fail(
              new WorkflowError(
                "CAMPAIGN_UNAVAILABLE",
                "Campaign publication guard is unavailable",
              ),
            )
          : Effect.void),
      commit,
      destination: bound?.pr ? { ...destination, pr: bound.pr } : destination,
    });
    if (result.commit !== commit)
      return yield* new WorkflowError(
        "DELIVERY_CHANGED",
        "Published commit differs from retained reviewed publication binding",
      );
    e = yield* this.c.transitions.move(e, "awaiting_merge", (current) => ({
      finishing: {
        ...current.finishing,
        schema_version: 1,
        publication: {
          ...(current.finishing?.publication ?? e.finishing!.publication!),
          pr: result.pr,
        },
        ...(current.finishing?.synchronization && {
          synchronization: current.finishing.synchronization.map((a) =>
            a.ordinal === synchronization?.ordinal ? { ...a, stage: "published" as const } : a,
          ),
        }),
      },
      delivered_commit: result.commit,
      pr_screenshot_warning: result.screenshot_warning ?? removeOwnedField,
      pull_request_reference: result.pr ?? removeOwnedField,
    }));
    if (this.c.campaigns) e = yield* this.c.campaigns.afterPublication(e);
    yield* this.c.transitions.notice(
      e,
      p.delivery === "branch"
        ? "Branch preserved; finish to validate and clean up."
        : "PR ready; request merge approval with abra_work_approve.",
    );
    return p.delivery === "branch" ? yield* this.finish(e, p) : e;
  });
  finish = Effect.fn("Finalization.finishInternal")(
    { self: this },
    function* (e: Execution, p: Project, assessment?: DeliveryAssessment) {
      return yield* this.finishOperation(e, p, assessment).pipe(
        Effect.catchIf(
          (error) => error.code === "FORGE_OBSERVATION_FAILED",
          (error) =>
            this.wait(e, {
              category: "retryable",
              code: error.code,
              reason: error.message,
              owner: "forge",
            }),
        ),
        Effect.catchIf(
          (error) =>
            ["FINISHING_CHANGED", "DELIVERY_CHANGED"].includes(error.code) &&
            e.current_phase === "awaiting_merge",
          () =>
            Effect.gen({ self: this }, function* () {
              // The failed guard submitted nothing. Re-evaluate the new revision next poll.
              e = { ...e, delivery_wait: undefined };
              return yield* this.c.records.saveOwned(e, ["delivery_wait"]);
            }),
        ),
      );
    },
  );
  wait = Effect.fn("Finalization.waitForDelivery")(
    { self: this },
    function* (
      e: Execution,
      result: Extract<OperationResult, { category: "waiting" | "retryable" }>,
    ) {
      if (!e.delivered_commit)
        return yield* new WorkflowError(
          "DELIVERY_REQUIRED",
          "Cannot wait without exact delivery identity",
        );
      const now = yield* Clock.currentTimeMillis;
      const attempts =
        e.delivery_wait?.code === result.code ? nextAttemptCount(e.delivery_wait.attempts) : 1;
      e = {
        ...e,
        delivery_wait: {
          ...result,
          fingerprint: e.delivered_commit,
          attempts,
          observed_at: now,
          next_check_at: nextCheckAt(now, attempts),
        },
      };
      e = { ...e, error_or_recovery_reason: undefined };
      return yield* this.c.records.saveOwned(e, ["delivery_wait", "error_or_recovery_reason"]);
    },
  );
  private finishOperation = Effect.fn("Finalization.finishOperation")(
    { self: this },
    function* (e: Execution, p: Project, assessment?: DeliveryAssessment) {
      if (e.current_phase === "completed") return e;
      if (!["awaiting_merge", "cleaning"].includes(e.current_phase))
        return yield* new WorkflowError(
          "DELIVERY_REQUIRED",
          "Issue has not reached delivery/cleanup",
        );
      yield* this.c.sessions.idle(e);
      if (e.current_phase === "awaiting_merge") {
        const finishing = yield* this.c.finishing.prepare(e, p);
        e = finishing.execution;
        if (!finishing.ready) return e;
        yield* this.c.git.validate(p, e);
        if ((yield* submittedContent(this.c.git, e)).head !== e.delivered_commit)
          return yield* new WorkflowError(
            "DELIVERY_CHANGED",
            "The delivered revision differs from the submitted candidate",
          );
        if (p.delivery === "github-pr") {
          const pr = yield* this.c.delivery.inspect(p, e);
          if (pr?.state !== "MERGED") {
            if (e.merge_approval_required !== false) {
              if (
                !targetReceipts(e, "merge").current.some(
                  (a) =>
                    a.kind === "merge" && a.fingerprint === e.delivered_commit && a.authorized_at,
                )
              )
                return yield* new WorkflowError(
                  "MERGE_APPROVAL",
                  "Human authorization is required before merge",
                );
            }
            const clearance = yield* this.c.feedback.clearance(e, p, pr, assessment);
            e = clearance.execution;
            if (clearance.blocker) return yield* this.wait(e, clearance.blocker);
            const guard = () =>
              Effect.gen({ self: this }, function* () {
                e = yield* this.c.records.ownedSnapshot(e);
                yield* this.c.sessions.idle(e);
                if (e.stop_status)
                  return yield* new WorkflowError(
                    "FINISHING_CHANGED",
                    "Finishing ownership changed",
                  );
                const preflight = yield* this.c.finishing.preflight(e, p);
                e = preflight.execution;
                if (!preflight.ready)
                  return yield* new WorkflowError(
                    "FINISHING_CHANGED",
                    "Cleanup readiness changed before merge",
                  );
                const binding = e.finishing?.publication;
                if (
                  !binding ||
                  binding.commit !== e.delivered_commit ||
                  binding.archived_tree !== (yield* submittedContent(this.c.git, e)).tree
                )
                  return yield* new WorkflowError(
                    "FINISHING_CHANGED",
                    "Current publication binding is unavailable or changed",
                  );
                if (this.c.campaigns) yield* this.c.campaigns.beforePublication(e);
                else if (e.campaign_source)
                  return yield* new WorkflowError(
                    "CAMPAIGN_UNAVAILABLE",
                    "Campaign publication guard is unavailable",
                  );
              });
            yield* guard();
            const result = yield* this.c.delivery.merge(p, e, clearance.assessment, guard);
            if (result.category === "waiting" || result.category === "retryable")
              return yield* this.wait(e, result);
            if (
              result.category === "verification" &&
              ["CI_FAILED", "CI_CANCELLED", "REVIEW_FAILED"].includes(result.code)
            ) {
              e = {
                ...e,
                delivery_block: result.code as "CI_FAILED" | "CI_CANCELLED" | "REVIEW_FAILED",
              };
              e = yield* this.c.records.saveOwned(e, ["delivery_block"]);
            }
            if (result.category === "verification" || result.category === "recovery")
              return yield* this.c.transitions.fail(
                e,
                new WorkflowError(result.code, result.reason),
                result.category === "verification" ? "blocked" : "recovery_required",
              );
          }
        }
        e = yield* this.c.transitions.move(e, "cleaning", {
          delivery_receipt: yield* this.c.delivery.evidence(p, e),
          delivery_wait: removeOwnedField,
        });
        if (this.c.campaigns) e = yield* this.c.campaigns.afterPublication(e);
      }
      return yield* this.cleanup(e, p);
    },
  );
  cleanup = Effect.fn("Finalization.cleanup")({ self: this }, function* (e: Execution, p: Project) {
    yield* progress({ stage: "cleanup", status: "started" });
    if (!(e.workflow_policy === "research-only" ? e.report_receipt : e.delivery_receipt))
      return yield* new WorkflowError("DELIVERY_REQUIRED", "No verified preservation receipt");
    yield* this.c.sessions.idle(e);
    const obligations = yield* this.c.obligations.recheck(e);
    e = obligations.execution;
    if (obligations.blocked) return e;
    if (e.workflow_policy === "research-only") e = yield* this.c.reports.verify(e);
    if (e.workflow_policy !== "research-only") {
      e = { ...e, delivery_receipt: yield* this.c.delivery.evidence(p, e) };
      e = yield* this.c.records.saveOwned(e, ["delivery_receipt"]);
    }
    e = yield* this.c.workspaces.retire(p, e, (candidate, fields) =>
      this.c.records.saveOwned(candidate, fields),
    );
    yield* this.c.coordination.with(() =>
      Effect.gen({ self: this }, function* () {
        e = yield* this.c.records.commitOwned(e, { pending_issue_status: "closed" });
        e = yield* this.c.operations.reflectIssue(e);
      }),
    );
    e = yield* this.notifyCompletion(e);
    yield* progress({ stage: "cleanup", status: "completed" });
    return e;
  });
}
