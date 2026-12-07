import { planConflictOnStartedWork } from "./approval-receipts.ts";
import { verifiedEvidence } from "./evidence.ts";
import { contentFingerprint } from "../sandbox/objects.ts";
import { reviewSatisfied } from "./proposal-review-contracts.ts";
import { selectReview, type ProposalReviews } from "./proposal-reviews.ts";
import { capturePlanBrief } from "../openspec/plan-brief.ts";
import { planSteps } from "../openspec/plan-steps.ts";
import { WorkflowError } from "../errors.ts";
import { tryDomainValue } from "../effect.ts";
import { measureReconcile } from "../observability.ts";
import { removeOwnedField } from "../storage/store.ts";
import type { ExecutionRecovery, RecoveryOutcome } from "./execution-recovery.ts";
import type { PlanningBaselines } from "./planning.ts";
import type { WorkAdmission } from "./admission.ts";
import { type Messages } from "./messaging/messages.ts";
import {
  MessageSendSchema,
  MessageFollowUpSchema,
  messageRequests,
  requiresResponse,
} from "@abracode/contracts/workflow/message-contracts";
import {
  OperationAction,
  StorageKey,
  ToolName,
  FindingId,
  timestamp,
  IssueId,
  SessionId,
  RequestId,
} from "@abracode/contracts/identities";
import { Finalization } from "./finishing/pipeline.ts";
import { Finishing } from "./finishing/preparation.ts";
import { activeSynchronization } from "./finishing/synchronization.ts";
import { ExecutionTransitions } from "./transitions.ts";
import { Records, type ExecutionPatch } from "../storage/store.ts";
import { Corrections } from "./corrections.ts";
import { createHash } from "node:crypto";
import { Scopes } from "./scopes.ts";
import { Reports } from "../reporting/reports.ts";
import { type Scope } from "../work/scope.ts";
import { Obligations } from "./obligations.ts";
import { Clock, Effect, Match } from "effect";
import {
  CrewError,
  identifier,
  terminal,
  type Config,
  type Execution,
  type Project,
  type Role,
} from "../domain.ts";
import { type WorkGraph } from "../work/graph.ts";
import { OpenSpec } from "../openspec/adapter.ts";
import { Git } from "../git/repository.ts";
import { type Delivery } from "../git/delivery.ts";
import { type Authorizations, type CheckpointEvidence } from "./authorization.ts";
import { Queries } from "./queries.ts";
import { CodingChecks } from "./checks.ts";
import { specVerificationPassed } from "@abracode/contracts/workflow/review-contracts";
import { WorkerSessions, workerSessionID } from "./sessions.ts";
import { decideVerificationContinuation } from "./verification-continuation.ts";
import { Operations } from "./operations.ts";

export interface AdvancementDependencies {
  readonly proposalReviews: ProposalReviews;
  readonly config: Config;
  readonly planning: PlanningBaselines;
  readonly authorizations: Authorizations;
  readonly checkpoints: CheckpointEvidence;
  readonly admission: WorkAdmission;
  readonly recovery: ExecutionRecovery;
  readonly records: Records;
  readonly work: WorkGraph;
  readonly spec: OpenSpec;
  readonly git: Git;
  readonly delivery: Delivery;
  readonly obligations: Obligations;
  readonly operations: Operations;
  readonly scopes: Scopes;
  readonly corrections: Corrections;
  readonly reports: Reports;
  readonly queries: Queries;
  readonly sessions: WorkerSessions;
  readonly messages: Messages;
  readonly checks: CodingChecks;
  readonly transitions: ExecutionTransitions;
  readonly finishing: Finishing;
  readonly finalization: Finalization;
}

type ControlAction =
  | "pause"
  | "interrupt"
  | "resume"
  | "retry"
  | "steer"
  | "advance"
  | "replan"
  | "recover_planning";
type ControlRequest = { readonly id: RequestId; readonly sender: SessionId };

export class Advancement {
  constructor(private c: AdvancementDependencies) {}
  get close() {
    return this.c.operations.close;
  }
  recordSupervisor = (sessionID: SessionId) =>
    this.c.records.store.set(StorageKey.make("supervisor/session"), sessionID);
  recordWorkerTools = (
    sessionID: SessionId,
    model: import("../domain.ts").WorkerModel,
    names: ToolName[],
  ) =>
    timestamp.pipe(
      Effect.flatMap((at) =>
        this.c.records.store.set(StorageKey.make(`worker-tools/${sessionID}`), {
          model,
          names,
          at,
        }),
      ),
    );
  private withOwnedRecord<A>(
    id: IssueId,
    action: string,
    body: (e: Execution) => Effect.Effect<A, CrewError>,
  ) {
    return this.c.operations.owned(id, OperationAction.make(action), () =>
      Effect.gen({ self: this }, function* () {
        return yield* body(yield* this.get(id));
      }),
    );
  }
  private withOwnedExecution<A>(
    id: IssueId,
    action: string,
    body: (e: Execution, p: Project) => Effect.Effect<A, CrewError>,
  ) {
    return this.withOwnedRecord(id, action, (e) =>
      Effect.gen({ self: this }, function* () {
        return yield* body(e, yield* this.project(e));
      }),
    );
  }
  start = (id: IssueId, supervisor?: SessionId) =>
    Effect.gen({ self: this }, function* () {
      yield* tryDomainValue(identifier, id);
      return yield* this.c.operations.owned(id, OperationAction.make("start"), () =>
        Effect.gen({ self: this }, function* () {
          const outcome = yield* this.c.admission.start(id, supervisor);
          if (!("action" in outcome)) return outcome;
          const e = outcome.execution;
          if (outcome.action === "reconcile") return yield* this.reconcileExecution(e);
          return yield* this.checkpointExecution(e).pipe(
            Effect.tapError((error) => this.c.transitions.fail(e, error, "recovery_required")),
          );
        }),
      );
    });
  private get = (id: IssueId) => this.c.queries.get(id);
  recordWorkerFailure = (...args: Parameters<WorkerSessions["recordFailure"]>) =>
    this.c.sessions.recordFailure(...args);
  private project = (e: Execution) => this.c.queries.effectiveProject(e);
  private sessionID = workerSessionID;
  private idle = (...args: Parameters<WorkerSessions["idle"]>) => this.c.sessions.idle(...args);
  private launch = (...args: Parameters<WorkerSessions["launch"]>) =>
    this.c.sessions.launch(...args);
  reviseScope = (id: IssueId, input: Scope) =>
    this.withOwnedRecord(id, "scope-revision", (e) =>
      Effect.gen({ self: this }, function* () {
        yield* this.idle(e);
        const issue = yield* this.c.work.show(id);
        const revised = yield* this.c.scopes.revise(e, input, (record) =>
          this.c.records.commitControl(record, issue.status === "blocked" ? "resume" : undefined),
        );
        const delivered = yield* this.c.authorizations.reconcilePlan(revised);
        yield* this.c.operations.notifyControl(id);
        return delivered;
      }),
    );
  correctFailure = Effect.fn("Advancement.correctFailure")(
    { self: this },
    function* (e: Execution, error: CrewError) {
      if (
        !["VERIFICATION_FAILED", "REVIEW_FAILED"].includes(error.code) ||
        e.stop_status ||
        e.workflow_policy === "research-only"
      )
        return;
      const source = error.code === "REVIEW_FAILED" ? "review" : "check";
      const text =
        source === "review"
          ? [
              e.review_receipt?.findings ?? error.message,
              ...(e.review_receipt?.spec_verification?.conflicts.map(
                (c) => `Conflict (${c.sources.join("; ")}): ${c.summary}`,
              ) ?? []),
            ].join("\n")
          : error.message;
      const fp = yield* contentFingerprint(this.c.git, e);
      if (source === "review" && e.review_receipt?.fingerprint !== fp) return;
      yield* this.c.checks.assertPlan(e);
      const key = FindingId.make(
        `${source}-${createHash("sha256").update(fp).update(text).digest("hex")}`,
      );
      const correction = yield* this.c.corrections.prepare(
        e,
        source,
        [key],
        text,
        source === "check" ? "in_scope" : (e.review_receipt?.scope_status ?? "uncertain"),
      );
      e = correction.execution;
      const { role } = correction;
      if (role) {
        e = yield* this.launch(e, role);
        return e;
      }
    },
  );
  advance = Effect.fn("Advancement.advance")({ self: this }, function* (id: IssueId) {
    return yield* this.withOwnedRecord(id, "advance", (e) =>
      this.checkpointExecution(e).pipe(
        Effect.catch((error) =>
          Effect.gen({ self: this }, function* () {
            // Refusing an explicit checkpoint while its worker is busy
            // must not revoke that worker's valid active assignment.
            if (["STOP_REQUESTED", "STALE_OPERATION", "WRITER_BUSY"].includes(error.code))
              return yield* error;
            const corrected = yield* this.correctFailure(e, error);
            if (corrected) return corrected;
            if (
              !["APPROVAL_REQUIRED", "MERGE_APPROVAL", "FORM_CONFLICT", "WRITER_BUSY"].includes(
                error.code,
              )
            )
              yield* this.c.transitions.fail(
                e,
                error,
                error.code === "PUBLICATION_UNCERTAIN" ? "recovery_required" : "blocked",
              );
            return yield* error;
          }),
        ),
      ),
    );
  });
  private checkpointPlanning = Effect.fn("Advancement.checkpointPlanning")(
    { self: this },
    function* (e: Execution, p: Project) {
      e = yield* this.c.transitions.move(e, "planning");
      if (e.workflow_policy !== "full-openspec") {
        const scope = yield* this.c.scopes.initialize(e, yield* this.c.work.show(e.issue_id));
        e = scope.execution;
        if (!scope.ready) return e;
        e = yield* this.c.transitions.move(e, "awaiting_plan_approval");
        if (e.plan_approval_required === false) return yield* this.beginApply(e, p);
        return yield* this.c.authorizations.reconcilePlan(e);
      }
      const { status } = yield* this.c.spec.plan(e);
      if (!e.approved_plan_tree)
        return yield* new WorkflowError("PLAN_INCOMPLETE", "No retained Explore plan tree");
      const artifact = status.artifacts.find((a) => a.id === "proposal" && a.status === "done");
      let proposal = "";
      const fingerprint = yield* this.c.checkpoints.plan(e, (path, content) => {
        if (path === artifact?.outputPath) proposal = content;
      });
      e = yield* this.c.transitions.move(e, "awaiting_plan_approval", (current) => ({
        ...this.c.planning.completionPatch(current, e),
        plan_fingerprint: fingerprint,
        ...(e.proposal_review &&
          fingerprint && {
            proposal_reviews: selectReview(e, fingerprint, artifact?.outputPath ?? "", proposal),
          }),
        ...(fingerprint && {
          plan_brief: capturePlanBrief(
            fingerprint,
            proposal.slice(0, 65536),
            e.plan_brief,
            e.approval_receipts.some((r) => r.kind === "plan" && r.fingerprint !== fingerprint),
          ),
        }),
      }));
      if (e.proposal_review) {
        e = yield* this.c.proposalReviews.reconcile(e, p);
        if (!reviewSatisfied(e)) return e;
      }
      if (e.plan_brief?.revised && e.plan_approval_required === false)
        yield* this.c.transitions.notice(
          e,
          "Plan revised. " +
            (e.plan_brief.changes?.split("\n")[0]?.slice(0, 240) ||
              "The updated brief is available in Plan.") +
            " Work can continue under the current approval policy.",
        );
      if (e.plan_approval_required === false) return yield* this.beginApply(e, p);
      return yield* this.c.authorizations.reconcilePlan(e);
    },
  );
  private checkpointApplying = Effect.fn("Advancement.checkpointApplying")(
    { self: this },
    function* (e: Execution) {
      if (e.workflow_policy === "full-openspec") yield* this.c.spec.implemented(e);
      yield* this.assertPlan(e);
      e = yield* this.c.transitions.move(e, "verifying");
      return yield* this.checkpointExecution(e);
    },
  );
  private checkpointVerifying = Effect.fn("Advancement.checkpointVerifying")(
    { self: this },
    function* (
      e: Execution,
      p: Project,
      completedRole: Role | undefined,
      trigger: "advance" | "resume" | "retry" | "background",
    ) {
      if (
        e.review_receipt?.passed &&
        p.delivery === "github-pr" &&
        e.effective_policy.publication &&
        e.effective_policy.publication !== "ready" &&
        !e.provisional
      ) {
        if (!this.c.delivery.provisional)
          return yield* new WorkflowError(
            "DRAFT_UNSUPPORTED",
            "Delivery adapter does not support provisional publication",
          );
        const draft = yield* this.c.delivery.provisional(p, e);
        if (!draft.pr)
          return yield* new WorkflowError(
            "DRAFT_PR",
            "Draft publication did not produce an owned PR",
          );
        e = {
          ...e,
          provisional: {
            head: draft.commit,
            pr: draft.pr,
            at: yield* Clock.currentTimeMillis,
          },
        };
        e = {
          ...e,
          pull_request_reference: draft.pr,
          pr_screenshot_warning: draft.screenshot_warning,
        };
        e = yield* this.c.records.saveOwned(e, [
          "provisional",
          "pull_request_reference",
          "pr_screenshot_warning",
        ]);
      }
      const review = e.review_receipt;
      const fingerprint = review?.passed ? yield* contentFingerprint(this.c.git, e) : undefined;
      const decision = decideVerificationContinuation({
        stage: "review-result",
        trigger,
        evidence: {
          review: review ? (review.passed ? "passed" : "failed") : "missing",
          completedReview: completedRole === "review",
          currentContent: review?.fingerprint === fingerprint,
          completeSpec:
            e.workflow_policy !== "full-openspec" ||
            specVerificationPassed(review?.spec_verification),
          currentChecks: e.verification_receipt?.fingerprint === fingerprint,
        },
      });
      if (decision.action === "refuse")
        return yield* new WorkflowError(decision.code, decision.reason);
      if (decision.action === "verify") return yield* this.verify(e, p);
      const steps =
        e.workflow_policy === "full-openspec"
          ? planSteps(e, yield* this.c.spec.implemented(e))
          : undefined;
      yield* this.assertPlan(e);
      e = yield* this.c.transitions.move(
        e,
        "archiving",
        steps
          ? {
              retained_steps: {
                change: e.openspec_change,
                fingerprint: e.plan_fingerprint!,
                steps,
              },
            }
          : {},
      );
      return yield* this.c.finalization.archive(yield* verifiedEvidence(e), p);
    },
  );
  checkpointExecution: (
    e: Execution,
    trigger?: "advance" | "resume" | "retry" | "background",
    recoveredRole?: Role,
  ) => Effect.Effect<Execution, CrewError> = Effect.fn("Advancement.checkpoint")(
    { self: this },
    function* (e: Execution, trigger = "advance", recoveredRole) {
      // A delayed explicit advance may arrive after scheduler-owned retirement.
      // Completed evidence is authoritative; its former worktree need not exist.
      if (terminal(e)) return e;
      if (planConflictOnStartedWork(e))
        return yield* new WorkflowError(
          "APPROVAL_REQUIRED",
          "Request a fresh plan approval before advancing this task.",
        );
      const p = yield* this.project(e);
      yield* this.c.git.validate(p, e);
      const obligations = yield* this.c.obligations.recheck(e);
      e = obligations.execution;
      if (obligations.blocked) {
        e = yield* this.c.sessions.releaseWaitingTurn(e);
        return e;
      }
      if (
        messageRequests(e.messages).some(
          (m) =>
            m.generation === e.control_generation &&
            m.assignment_id === e.prompt_id &&
            requiresResponse(m),
        )
      )
        return e;
      yield* this.idle(e);
      yield* this.c.corrections.assertArchives(e);
      const completed = yield* this.c.sessions.requireCompleted(e);
      e = completed.execution;
      const completedRole = completed.role ?? recoveredRole;
      return yield* Match.value(e.current_phase).pipe(
        Match.whenOr("exploring", "planning", () => this.checkpointPlanning(e, p)),
        Match.when("awaiting_plan_approval", () => this.beginApply(e, p)),
        Match.when("researching", () =>
          this.c.reports.verify(e).pipe(
            Effect.flatMap((verified) => this.c.transitions.move(verified, "cleaning")),
            Effect.flatMap((cleaning) => this.c.finalization.cleanup(cleaning, p)),
          ),
        ),
        Match.when("applying", () => this.checkpointApplying(e)),
        Match.when("verifying", () => this.checkpointVerifying(e, p, completedRole, trigger)),
        Match.when("archiving", () =>
          verifiedEvidence(e).pipe(
            Effect.flatMap((verified) => this.c.finalization.archive(verified, p)),
          ),
        ),
        Match.when("delivering", () => this.c.finalization.deliver(e, p)),
        Match.when("awaiting_merge", () => this.c.finalization.finish(e, p)),
        Match.when("cleaning", () => this.c.finalization.cleanup(e, p)),
        Match.when("completed", () => Effect.succeed(e)),
        Match.whenOr(
          "queued",
          "claiming",
          "provisioning",
          "blocked",
          "failed",
          "interrupted",
          "recovery_required",
          (phase) =>
            Effect.fail(
              new WorkflowError("PHASE", `Cannot advance ${phase}; use retry/resume/reconcile`),
            ),
        ),
        Match.exhaustive,
      );
    },
  );
  private assertPlan = (...args: Parameters<CodingChecks["assertPlan"]>) =>
    this.c.checks.assertPlan(...args);
  beginApply = Effect.fn("Advancement.beginApply")(
    { self: this },
    function* (e: Execution, p: Project) {
      if (e.proposal_review) {
        e = yield* this.c.proposalReviews.reconcile(e, p);
        if (!reviewSatisfied(e)) return e;
      }
      yield* this.c.checks.prepareApply(e);
      if (activeSynchronization(e)) {
        const committed = yield* this.c.transitions.move(e, "verifying");
        return yield* this.verify(committed, p);
      }
      const research = e.workflow_policy === "research-only";
      e = yield* this.c.transitions.move(e, research ? "researching" : "applying");
      e = yield* this.launch(e, research ? "research" : "apply");
      return e;
    },
  );
  private verify = (...args: Parameters<CodingChecks["verify"]>) => this.c.checks.verify(...args);

  reserveCheckpointResponse = (...args: Parameters<Authorizations["reserveResponse"]>) =>
    this.c.authorizations.reserveResponse(...args);
  approve = Effect.fn("Advancement.approve")(
    { self: this },
    function* (id: IssueId, kind: "plan" | "merge", supervisor: SessionId) {
      yield* this.c.authorizations.assertActor(supervisor);
      return yield* this.withOwnedExecution(id, "approve", (e, p) =>
        Effect.gen({ self: this }, function* () {
          if (
            kind === "merge" &&
            ["cleaning", "completed"].includes(e.current_phase) &&
            this.c.checkpoints.status(e, "merge") === "approved"
          ) {
            // The receipt is already committed; do not touch a retired worktree or create a form.
            return e;
          }
          const recoveringPlan = kind === "plan" && planConflictOnStartedWork(e);
          if (!recoveringPlan) yield* this.idle(e);
          if (
            !recoveringPlan &&
            e.current_phase !== (kind === "plan" ? "awaiting_plan_approval" : "awaiting_merge")
          )
            return yield* new WorkflowError(
              "APPROVAL_PHASE",
              "Approval does not match current phase",
            );
          if (kind === "merge") {
            const finishing = yield* this.c.finishing.prepare(e, p);
            e = finishing.execution;
            if (!finishing.ready) return e;
          }
          if (kind === "plan" && !reviewSatisfied(e)) return e;
          const collected = yield* this.c.authorizations.collect(e, kind, supervisor);
          e = collected.execution;
          const { decision, receipt } = collected;
          if (decision === "pending")
            return { execution: e, approval_required: true, form_id: receipt.form_id };
          if (decision === "rejected") {
            if (!recoveringPlan) yield* this.c.transitions.rejectCheckpoint(e, kind);
            return yield* new WorkflowError("APPROVAL_REJECTED", "Human rejected this checkpoint");
          }
          return yield* kind === "plan" && !recoveringPlan
            ? this.beginApply(e, p)
            : Effect.succeed(e);
        }),
      );
    },
  );
  finish = Effect.fn("Advancement.finish")({ self: this }, function* (id: IssueId) {
    return yield* this.withOwnedExecution(id, "finish", (e, p) =>
      planConflictOnStartedWork(e)
        ? Effect.fail(
            new WorkflowError(
              "APPROVAL_REQUIRED",
              "Request a fresh plan approval before finishing this task.",
            ),
          )
        : (e.workflow_policy === "research-only" && e.current_phase === "researching"
            ? this.checkpointExecution(e)
            : this.c.finalization.finish(e, p)
          ).pipe(
            Effect.tapError((error) =>
              Effect.gen({ self: this }, function* () {
                e = { ...e, error_or_recovery_reason: error.message };
                yield* this.c.records.saveOwned(e, ["error_or_recovery_reason"]);
              }),
            ),
          ),
    );
  });
  workMessage = Effect.fn("Advancement.workMessage")(
    { self: this },
    function* (input: typeof MessageSendSchema.Type, sender: SessionId) {
      return yield* this.withOwnedRecord(input.issue_id, "message", (e) =>
        Effect.gen({ self: this }, function* () {
          const saved = yield* this.c.messages.request(e, sender, input);
          return messageRequests(saved.messages).find((m) => m.request_id === input.request_id)!;
        }),
      );
    },
  );
  workMessageFollowUp = Effect.fn("Advancement.workMessageFollowUp")(
    { self: this },
    function* (input: typeof MessageFollowUpSchema.Type, sender: SessionId) {
      return yield* this.withOwnedRecord(input.issue_id, "message-follow-up", (e) =>
        this.c.messages
          .followUp(e, sender, input.request_id, input.follow_up_id)
          .pipe(
            Effect.map((saved) =>
              messageRequests(saved.messages).find((m) => m.request_id === input.request_id)!,
            ),
          ),
      );
    },
  );
  private steer = Effect.fn("Advancement.steer")(
    { self: this },
    function* (e: Execution, text?: string, request?: ControlRequest) {
      if (!(text && this.sessionID(e)))
        return yield* new WorkflowError(
          "STEER",
          "An active session and steering text are required",
        );
      if (!request)
        return yield* new WorkflowError(
          "MESSAGE_ID",
          "Steering requires a stable request identity and trusted sender",
        );
      return yield* this.c.sessions.messages.send(e, request.sender, request.id, text);
    },
  );
  private replan = Effect.fn("Advancement.replan")(
    { self: this },
    function* (
      e: Execution,
      action: "replan" | "recover_planning",
      text?: string,
      request?: ControlRequest,
    ) {
      if (e.stop_status || e.current_phase === "interrupted")
        return yield* new WorkflowError(
          "CONTROL_PAUSED",
          "Resume paused work explicitly before replanning",
        );
      if (action === "replan" && e.workflow_policy !== "full-openspec") {
        return yield* new WorkflowError(
          "SCOPE_REVISION",
          "Use abra_work_scope with the complete revised contract",
        );
      }
      if (
        ["archiving", "delivering", "awaiting_merge", "cleaning", "completed"].includes(
          e.current_phase,
        )
      )
        return yield* new WorkflowError("REPLAN_PHASE", "Replan must precede archival/delivery");
      if (!request)
        return yield* new WorkflowError(
          "MESSAGE_ID",
          "Planning control requires a stable request identity and trusted sender",
        );
      if (e.proposal_review && e.current_phase === "awaiting_plan_approval")
        e = yield* this.c.proposalReviews.supersede(e);
      const prepared = yield* this.c.planning.prepare(
        e,
        yield* this.project(e),
        action,
        request,
        text,
      );
      e = prepared.execution;
      if (!prepared.ready) return e;
      const issue = yield* this.c.work.show(e.issue_id);
      e = yield* this.c.transitions.move(
        e,
        "planning",
        {
          active_role: removeOwnedField,
          plan_fingerprint: removeOwnedField,
          verification_receipt: removeOwnedField,
          review_receipt: removeOwnedField,
          retry_instructions: text ?? removeOwnedField,
        },
        "replan",
        issue.status === "blocked" ? "resume" : undefined,
      );
      e = yield* this.launch(e, "explore");
      return e;
    },
  );
  private resume = Effect.fn("Advancement.resume")(
    { self: this },
    function* (e: Execution, action: "resume" | "retry", text?: string) {
      const checkpoint = decideVerificationContinuation({
        stage: "resume-checkpoint",
        trigger: action,
        condition: !["blocked", "failed", "interrupted", "recovery_required"].includes(
          e.current_phase,
        )
          ? "running"
          : e.stop_status === "requested"
            ? "stopping"
            : e.paused_session_id && e.stop_status === "confirmed" && e.resume_phase
              ? "suspended"
              : "retained",
      });
      if (checkpoint.action === "refuse")
        return yield* new WorkflowError(checkpoint.code, checkpoint.reason);
      if (checkpoint.action === "resume-worker") {
        const resumed = yield* this.c.sessions.resumeSuspended(e);
        if (!resumed.admitted) return resumed.execution;
        return yield* this.c.transitions.move(resumed.execution, e.resume_phase!, {
          paused_session_id: removeOwnedField,
          stop_status: removeOwnedField,
          capacity_reservation: {
            role: e.active_role!,
            generation: e.control_generation,
            status: "admitted",
            session_id: e.paused_session_id,
            prompt_id: e.prompt_id,
          },
        });
      }
      if (e.stop_status === "confirmed")
        e = yield* this.c.planning.continue(e, yield* this.project(e));
      const changes: ExecutionPatch = {
        stop_status: removeOwnedField,
        ...(action === "retry" && text && { retry_instructions: text }),
      };
      let phase = e.resume_phase;
      if (phase === "verifying") {
        const review = e.review_receipt;
        const decision = decideVerificationContinuation({
          stage: "blocked-verification",
          trigger: action,
          evidence: {
            incompleteSpec:
              e.workflow_policy === "full-openspec" &&
              review?.passed === true &&
              !specVerificationPassed(review.spec_verification),
            failedReview: review?.passed === false,
            scopeConflict:
              review?.scope_status !== "in_scope" &&
              e.decisions?.some(
                (d) => d.generation === e.control_generation && d.status === "open",
              ),
            suppliedCorrection: Boolean(text),
          },
        });
        if (decision.action === "refuse")
          return yield* new WorkflowError(decision.code, decision.reason);
        if (decision.action === "retry-checks" || decision.action === "retry-apply") {
          changes.review_receipt = removeOwnedField;
          changes.verification_receipt = removeOwnedField;
          changes.retry_instructions =
            text ??
            (decision.action === "retry-checks"
              ? decision.reason
              : (review?.findings ?? removeOwnedField));
          if (decision.action === "retry-apply") phase = "applying";
        }
      }
      if (!phase) {
        const missing = decideVerificationContinuation({
          stage: "resume-checkpoint",
          trigger: action,
          condition: "missing",
        });
        if (missing.action === "refuse")
          return yield* new WorkflowError(missing.code, missing.reason);
        return yield* new WorkflowError("RECOVERY_REQUIRED", missing.reason);
      }
      yield* this.idle(e);
      const issue = yield* this.c.work.show(e.issue_id);
      if (
        issue.assignee !== e.execution_id &&
        (phase !== "claiming" || issue.status !== "open" || issue.assignee)
      )
        return yield* new WorkflowError(
          "CLAIM_LOST",
          "Cannot resume work owned by another execution",
        );
      if ((phase === "claiming" || phase === "provisioning") && !e.capacity_reservation)
        changes.capacity_observed_idle = true;
      e = yield* this.c.transitions.move(
        e,
        phase,
        changes,
        action === "retry" ? "review_retry" : undefined,
        issue.status === "blocked" ? "resume" : undefined,
      );
      if (
        e.capacity_wait ||
        ["claiming", "provisioning", "awaiting_plan_approval", "awaiting_merge"].includes(phase)
      )
        return yield* this.reconcileExecution(e);
      if (["exploring", "planning", "applying", "researching"].includes(phase)) {
        e = yield* this.launch(
          e,
          phase === "researching" ? "research" : phase === "applying" ? "apply" : "explore",
        );
        return e;
      }
      return yield* this.checkpointExecution(e, action);
    },
  );
  control = (id: IssueId, action: ControlAction, text?: string, request?: ControlRequest) =>
    Match.value(action).pipe(
      Match.when("advance", () => this.advance(id)),
      Match.whenOr("pause", "interrupt", (action) =>
        this.c.transitions.pause(id, action === "pause"),
      ),
      Match.when("steer", () =>
        this.withOwnedRecord(id, "control", (e) => this.steer(e, text, request)),
      ),
      Match.whenOr("replan", "recover_planning", (mode) =>
        this.withOwnedRecord(id, "control", (e) => this.replan(e, mode, text, request)),
      ),
      Match.whenOr("resume", "retry", (mode) =>
        this.withOwnedRecord(id, "control", (e) => this.resume(e, mode, text)),
      ),
      Match.exhaustive,
    );
  reconcile: (id?: IssueId) => Effect.Effect<Execution[], CrewError> = Effect.fn(
    "Advancement.reconcile",
  )(
    { self: this },
    function* (id?: IssueId) {
      const records = id
        ? [yield* this.get(id)]
        : (yield* this.c.records.executions).filter(
            (e) => !terminal(e) || e.finishing?.completion_notice?.status === "pending",
          );
      return yield* Effect.forEach(
        records,
        (record) =>
          this.withOwnedRecord(record.issue_id, "reconcile", (e) =>
            this.reconcileExecution(e).pipe(
              Effect.catch((error) =>
                Effect.gen({ self: this }, function* () {
                  if (error.code === "FORM_CONFLICT") return yield* this.get(e.issue_id);
                  if (["STOP_REQUESTED", "STALE_OPERATION"].includes(error.code))
                    return yield* error;
                  if (e.stop_status === "requested")
                    return yield* this.c.records.saveOwned(
                      { ...e, error_or_recovery_reason: error.message },
                      ["error_or_recovery_reason"],
                    );
                  const corrected = yield* this.correctFailure(e, error);
                  if (corrected) return corrected;
                  if (
                    error.code === "FORGE_OBSERVATION_FAILED" &&
                    e.current_phase === "awaiting_merge"
                  )
                    return yield* this.c.finalization.wait(e, {
                      category: "retryable",
                      code: error.code,
                      reason: error.message,
                      owner: "forge",
                    });
                  return yield* this.c.transitions.fail(
                    e,
                    error,
                    ["VERIFICATION_FAILED", "REVIEW_FAILED"].includes(error.code)
                      ? "blocked"
                      : "recovery_required",
                  );
                }),
              ),
            ),
          ).pipe(
            Effect.catchIf(
              (error) => ["LOCKED", "STOP_REQUESTED", "STALE_OPERATION"].includes(error.code),
              () => this.get(record.issue_id),
            ),
          ),
        { concurrency: Math.max(2, this.c.config.max_workers) },
      );
    },
    measureReconcile,
  );
  private reconcileExecution = (e: Execution): Effect.Effect<Execution, CrewError> =>
    this.c.recovery.recover(e).pipe(
      Effect.flatMap((outcome: RecoveryOutcome) => {
        if (!("action" in outcome)) return Effect.succeed(outcome);
        if (outcome.action === "beginApply")
          return this.beginApply(outcome.execution, outcome.project);
        return this.checkpointExecution(outcome.execution, "background", outcome.completedRole);
      }),
    );
}
