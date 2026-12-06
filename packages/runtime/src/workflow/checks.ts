import type { PRScreenshot } from "@abracode/contracts/workflow/review-contracts";
import { WorkerReportRefusal } from "../errors.ts";
import type { CodingExecution } from "./coding-execution.ts";
import { contentFingerprint, submittedContent } from "../sandbox/objects.ts";
import { WorkflowError } from "../errors.ts";
import { readReviewChanges } from "../git/review-changes.ts";
import { progress } from "../opencode/progress.ts";
import { timestamp, IssueId, SessionId, RelativePath } from "@abracode/contracts/identities";

import type { CheckpointEvidence } from "./authorization.ts";
import { Clock, Effect } from "effect";
import { type Execution, type Project } from "../domain.ts";
import { removeOwnedField, type Records } from "../storage/store.ts";
import { type Git } from "../git/repository.ts";
import { type OpenSpec } from "../openspec/adapter.ts";
import { verificationCommand } from "../config/contracts.ts";
import { type Coordination } from "./coordination.ts";
import { type WorkerSessions } from "./sessions.ts";
import { type Queries } from "./queries.ts";
import { decode } from "../decode.ts";
import { priorReport, recordReport, type Delivery } from "../sandbox/report-receipts.ts";
import { tryDomainValue } from "../effect.ts";
import { isActiveWorker } from "./worker-assignment.ts";
import { activeSynchronization } from "./finishing/synchronization.ts";
import {
  ReviewReportSchema,
  type PatchAssessment,
  reviewScope,
  specVerificationPassed,
  type SpecVerification,
} from "@abracode/contracts/workflow/review-contracts";
/** Owns planning fingerprints, successful check receipts and independent Review reports. */
export class CodingChecks {
  constructor(
    private records: Records,
    private git: Git,
    private spec: OpenSpec,
    private sessions: WorkerSessions,
    private coordination: Coordination,
    private queries: Queries,
    private checkpoints: CheckpointEvidence,
    private coding?: Pick<
      CodingExecution,
      "verify" | "reviewGuidance" | "reconcileVerification" | "assertClean"
    >,
  ) {}
  reconcileVerification = (e: Execution) =>
    this.coding?.reconcileVerification(e) ?? Effect.succeed(e);
  private launch = (e: Execution, role: "review") => this.sessions.launch(e, role);
  private get = (id: IssueId) => this.queries.get(id);
  assertPlan = Effect.fn("CodingChecks.assertPlan")({ self: this }, function* (e: Execution) {
    if (e.workflow_policy === "full-openspec") yield* this.spec.assertSchema(e);
    return yield* this.checkpoints.assertPlan(e);
  });
  /** Prepare approved content for a fresh Apply turn; callers retain phase and turn authority. */
  prepareApply = Effect.fn("CodingChecks.prepareApply")({ self: this }, function* (e: Execution) {
    if (e.workflow_policy === "full-openspec") yield* this.spec.plan(e);
    return yield* this.assertPlan(e);
  });
  verify = Effect.fn("CodingChecks.verify")(
    { self: this },
    function* (e: Execution, _project: Project) {
      if (!e.configuration_snapshot?.sandbox)
        return yield* new WorkflowError(
          "SANDBOX_UNAVAILABLE",
          "Configure the repository's qualified AX Workspace and reconnect the controller to run verification.",
        );
      const commands = e.configuration_snapshot.sandbox_checks;
      if (!commands?.length)
        return yield* new WorkflowError(
          "CHECKS_MISSING",
          "Configure at least one explicit verification command.",
        );
      if (e.workflow_policy === "full-openspec") yield* this.spec.implemented(e);
      yield* this.assertPlan(e);
      const before = (yield* submittedContent(this.git, e)).fingerprint;
      yield* progress({ stage: "verify", status: "started", completed: 0, total: commands.length });
      if (!this.coding)
        return yield* new WorkflowError(
          "SANDBOX_UNAVAILABLE",
          "Missing sandbox verification transport",
        );
      const commandOwner = yield* this.records.campaignCommandReservation;
      if (commandOwner)
        return yield* this.records.commitOwned(e, {
          capacity_wait: {
            role: "review",
            reasons: [
              `Independent command capacity is held by campaign check ${commandOwner.operation_id}`,
            ],
            consuming: [],
            next_check_at: (yield* Clock.currentTimeMillis) + 1000,
          },
        });
      const verified = yield* this.coding.verify(e).pipe(Effect.result);
      if (verified._tag === "Failure") {
        if (verified.failure.code === "VERIFIER_CAPACITY")
          return yield* this.records.ownedSnapshot(e);
        return yield* verified.failure;
      }
      e = verified.success;
      if (
        before !== (yield* submittedContent(this.git, e)).fingerprint ||
        e.sandbox_checks?.head !== e.sandbox_actor?.candidate?.head ||
        !e.sandbox_checks?.retired
      )
        return yield* new WorkflowError(
          "CHECKS_MUTATED",
          "The verification receipt differs from the submitted candidate",
        );
      yield* progress({
        stage: "verify",
        status: "completed",
        completed: commands.length,
        total: commands.length,
      });
      const synchronization = activeSynchronization(e);
      const at = yield* timestamp;
      const check = {
        fingerprint: before,
        at,
        commands: commands.map((command) => verificationCommand(command).argv.join(" ")),
      };
      e = yield* this.records.commitOwned(e, (current) => ({
        ...(synchronization &&
          current.finishing?.synchronization && {
            finishing: {
              ...current.finishing,
              schema_version: 1,
              synchronization: current.finishing.synchronization.map((attempt) =>
                attempt.ordinal === synchronization.ordinal
                  ? { ...attempt, stage: "reviewing" as const }
                  : attempt,
              ),
            },
          }),
        check_history: [
          ...(current.check_history ?? []).filter((item) => item.fingerprint !== before),
          check,
        ].slice(-16),
        verification_receipt: {
          fingerprint: before,
          commands,
          at,
        },
        review_receipt: removeOwnedField,
        review_coverage: removeOwnedField,
      }));
      e = yield* this.launch(e, "review");
      return e;
    },
  );
  reviewChanges = Effect.fn("CodingChecks.reviewChanges")(
    { self: this },
    function* (session: SessionId, offset = 0, selected?: RelativePath) {
      const e = yield* this.records.workerAssignment(session);
      if (
        !e ||
        !e.object_directory ||
        !e.sandbox_actor?.candidate ||
        !this.coding ||
        !e.base_commit ||
        !e.worker_context_id ||
        !e.verification_receipt ||
        !isActiveWorker(e, session, { role: "review" })
      )
        return yield* new WorkflowError(
          "REVIEW_ROLE",
          "Assigned Review of verified content required",
        );
      const prompt = e.worker_context_id;
      const fingerprint = e.verification_receipt.fingerprint;
      if (fingerprint !== (yield* contentFingerprint(this.git, e)))
        return yield* new WorkflowError("REVIEW_STALE", "Verified content changed before review");
      const page = yield* readReviewChanges(
        this.git,
        e.object_directory,
        e.base_commit,
        offset,
        selected,
        {
          head: e.sandbox_actor.candidate.head,
          guidance: (paths) => this.coding!.reviewGuidance(e, paths),
        },
      );
      if (fingerprint !== (yield* contentFingerprint(this.git, e)))
        return yield* new WorkflowError("REVIEW_STALE", "Verified content changed during review");
      yield* this.coordination.with(() =>
        Effect.gen({ self: this }, function* () {
          let current = yield* this.get(e.issue_id);
          if (
            !isActiveWorker(current, session, {
              role: "review",
              generation: e.control_generation,
            }) ||
            current.worker_context_id !== prompt ||
            current.verification_receipt?.fingerprint !== fingerprint
          )
            return yield* new WorkflowError(
              "REVIEW_STALE",
              "Review assignment changed during the diff read",
            );

          const prior = current.review_coverage;
          const same =
            prior?.session_id === session &&
            prior.generation === e.control_generation &&
            prior.prompt_id === prompt &&
            prior.fingerprint === fingerprint;
          const through = same ? prior.through : 0;
          if (offset > through)
            return yield* new WorkerReportRefusal(
              "REVIEW_OFFSET",
              "Read the preceding review page first",
            );
          const end = selected ? through : offset + page.changes.length;
          current = {
            ...current,
            review_coverage: {
              session_id: session,
              generation: e.control_generation,
              fingerprint,
              prompt_id: prompt,
              unavailable: [
                ...new Set([
                  ...(same ? prior.unavailable : []),
                  ...page.changes.filter((f) => f.unavailable).map((f) => f.path),
                ]),
              ],
              through: Math.max(end, through),
              complete: (same && prior.complete) || (!selected && page.next_offset === undefined),
              limited: (same && prior.limited) || page.inventory_limited,
            },
          };
          yield* this.records.saveOwned(current, ["review_coverage"]);
        }),
      );
      return page;
    },
  );
  reviewReport = Effect.fn("CodingChecks.reviewReport")(
    { self: this },
    function* (
      session: SessionId,
      passed: boolean,
      findings: string,
      scope_status?: typeof import("@abracode/contracts/workflow/correction-contracts").ScopeDispositionSchema.Type,
      spec_verification?: SpecVerification,
      patch_assessments?: typeof PatchAssessment.Type,
      delivery?: Delivery,
      screenshot?: PRScreenshot,
    ) {
      const assigned = yield* this.records.workerAssignment(session);
      if (
        !assigned ||
        !assigned.object_directory ||
        !assigned.sandbox_actor?.candidate ||
        assigned.review_session_id !== session
      )
        return yield* new WorkflowError("REVIEW_ROLE", "Assigned Review session required");
      if (delivery && (yield* tryDomainValue(priorReport, assigned, delivery))) return assigned;
      const candidate = assigned.sandbox_actor.candidate;
      const actor = assigned.sandbox_actor.current.assignment.actor_uid;
      const fingerprint = yield* contentFingerprint(this.git, assigned);
      if (!this.coding)
        return yield* new WorkflowError(
          "WORKSPACE_UNAVAILABLE",
          "Reconnect the current Review actor before submitting a new report.",
        );
      yield* this.coding.assertClean(assigned);
      return yield* this.coordination.with(() =>
        Effect.gen({ self: this }, function* () {
          let e = yield* this.get(assigned.issue_id);
          if (delivery && (yield* tryDomainValue(priorReport, e, delivery))) return e;
          if (
            !isActiveWorker(e, session, {
              role: "review",
              generation: assigned.control_generation,
            }) ||
            e.verification_receipt?.fingerprint !== fingerprint ||
            e.prompt_id !== assigned.prompt_id ||
            e.worker_context_id !== assigned.worker_context_id ||
            e.sandbox_actor?.current.assignment.actor_uid !== actor ||
            e.sandbox_actor?.candidate?.head !== candidate.head
          )
            return yield* new WorkflowError(
              "REVIEW_ROLE",
              "Only the current assigned Review session may report matching verified content",
            );
          const report = yield* decode(
            ReviewReportSchema,
            {
              passed,
              findings,
              scope_status,
              spec_verification,
              patch_assessments,
              ...(screenshot && { pr_screenshot: screenshot }),
            },
            "Review report",
          );
          if (
            screenshot &&
            (!passed ||
              e.delivery_policy !== "github-pr" ||
              screenshot.repository_id !== e.repository_id ||
              !e.worker_evidence?.some(
                (item) =>
                  item.kind === "screenshot" &&
                  item.issue_id === e.issue_id &&
                  item.request_id === screenshot.request_id &&
                  item.hash === screenshot.hash &&
                  item.generation === e.control_generation,
              ))
          )
            return yield* new WorkerReportRefusal(
              "REVIEW_SCREENSHOT",
              "Select a retained PNG for this generation and target repository in a passing Review.",
            );
          if (e.workflow_policy === "full-openspec" && !report.spec_verification)
            return yield* new WorkerReportRefusal(
              "SPEC_VERIFICATION_REQUIRED",
              "Full-spec Review requires completeness, correctness, coherence and conflict evidence",
            );
          if (
            report.passed &&
            ((report.spec_verification && !specVerificationPassed(report.spec_verification)) ||
              (report.scope_status && report.scope_status !== "in_scope"))
          )
            return yield* new WorkerReportRefusal(
              "REVIEW_CONTRADICTION",
              "A passing Review cannot contain failed/unverified assessments or unresolved scope conflicts",
            );
          if (report.passed && e.worker_context_id) {
            const context = yield* this.queries.capturedWorkerPrompt(e);
            if (
              context.environment.tools.some((group) =>
                group.any_of.some((name) => name === "abra_review_changes"),
              )
            ) {
              const coverage = e.review_coverage;
              if (
                !coverage?.complete ||
                coverage.limited ||
                coverage.prompt_id !== e.worker_context_id ||
                coverage.unavailable.some(
                  (path) => !report.patch_assessments?.some((a) => a.path === path),
                ) ||
                coverage.fingerprint !== fingerprint ||
                coverage.session_id !== session ||
                coverage.generation !== e.control_generation
              )
                return yield* new WorkerReportRefusal(
                  "REVIEW_COVERAGE",
                  "Read all verified review pages and resolve missing patch evidence before passing Review",
                );
            }
          }
          e = {
            ...e,
            review_receipt: {
              ...report,
              ...(e.object_directory &&
                e.sandbox_actor?.candidate && {
                  actor_uid: e.sandbox_actor.current.assignment.actor_uid,
                  head: e.sandbox_actor.candidate.head,
                }),
              scope_status: reviewScope(report),
              session_id: session,
              fingerprint,
            },
          };
          return yield* this.records.commitOwned(e, {
            review_receipt: e.review_receipt,
            ...(yield* tryDomainValue(recordReport, e, delivery, { accepted: true, fingerprint })),
          });
        }),
      );
    },
  );
}
