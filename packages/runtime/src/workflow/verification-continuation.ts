type Trigger = "advance" | "resume" | "retry" | "background";

type ContinuationInput =
  | {
      stage: "worker";
      trigger: "advance" | "background";
      condition: "active" | "retained-admission" | "idle";
    }
  | { stage: "review-capacity"; trigger: "background"; condition: "matching-check" | "unverified" }
  | {
      stage: "review-result";
      trigger: Trigger;
      evidence: {
        review: "missing" | "passed" | "failed";
        completedReview: boolean;
        currentContent: boolean;
        completeSpec: boolean;
        currentChecks: boolean;
      };
    }
  | {
      stage: "resume-checkpoint";
      trigger: "resume" | "retry";
      condition: "running" | "stopping" | "suspended" | "retained" | "missing";
    }
  | {
      stage: "blocked-verification";
      trigger: "resume" | "retry" | "background";
      evidence: {
        incompleteSpec?: boolean;
        failedReview?: boolean;
        scopeConflict?: boolean;
        suppliedCorrection?: boolean;
      };
    };

export type VerificationError =
  | "REVIEW_MISSING"
  | "REVIEW_FAILED"
  | "SPEC_VERIFICATION_REQUIRED"
  | "VERIFICATION_STALE"
  | "REVIEW_SCOPE_DECISION"
  | "CONTROL_PHASE"
  | "STOP_PENDING"
  | "RECOVERY_REQUIRED";

export function decideVerificationContinuation(input: ContinuationInput) {
  switch (input.stage) {
    case "worker":
      if (input.trigger === "advance")
        return {
          action: "observe-worker",
          reason: "An explicit checkpoint needs current native completion",
        } as const;
      switch (input.condition) {
        case "idle":
          return {
            action: "checkpoint",
            reason: "Verification is ready for its retained checkpoint",
          } as const;
        case "active":
        case "retained-admission":
          return {
            action: "reconcile-worker",
            reason: "Reconcile the retained assignment and its original input",
          } as const;
      }
    case "review-capacity":
      switch (input.condition) {
        case "matching-check":
          return {
            action: "launch-review",
            reason: "Current content passed the independent checks",
          } as const;
        case "unverified":
          return {
            action: "refuse",
            code: "VERIFICATION_STALE",
            reason: "Content changed while awaiting Review capacity",
          } as const;
      }
    case "review-result": {
      const evidence = input.evidence;
      const condition =
        evidence.review === "missing"
          ? evidence.completedReview
            ? "completed-without-report"
            : "missing"
          : evidence.review === "failed" || !evidence.currentContent
            ? "failed-or-changed"
            : !evidence.completeSpec
              ? "incomplete-spec"
              : !evidence.currentChecks
                ? "stale-checks"
                : "verified";
      switch (condition) {
        case "missing":
          return {
            action: "verify",
            reason: "Run the checks required before independent Review",
          } as const;
        case "completed-without-report":
          return {
            action: "refuse",
            code: "REVIEW_MISSING",
            reason: "Independent Review completed without a matching report",
          } as const;
        case "failed-or-changed":
          return {
            action: "refuse",
            code: "REVIEW_FAILED",
            reason: "Review failed or reviewed content changed",
          } as const;
        case "incomplete-spec":
          return {
            action: "refuse",
            code: "SPEC_VERIFICATION_REQUIRED",
            reason: "Full-spec Review evidence is missing or incomplete; retry independent Review",
          } as const;
        case "stale-checks":
          return {
            action: "refuse",
            code: "VERIFICATION_STALE",
            reason: "Repository checks do not cover current content",
          } as const;
        case "verified":
          return {
            action: "archive",
            reason: "The current revision has matching checks and independent Review",
          } as const;
      }
    }
    case "resume-checkpoint":
      switch (input.condition) {
        case "running":
          return {
            action: "refuse",
            code: "CONTROL_PHASE",
            reason: "Execution does not need retry/resume",
          } as const;
        case "stopping":
          return {
            action: "refuse",
            code: "STOP_PENDING",
            reason:
              "Wait for owned operation and native worker termination before replacing a writer",
          } as const;
        case "suspended":
          return {
            action: "resume-worker",
            reason: "Resume the original suspended assignment after reserving capacity",
          } as const;
        case "missing":
          return {
            action: "refuse",
            code: "RECOVERY_REQUIRED",
            reason: "No verifiable resume checkpoint",
          } as const;
        case "retained":
          return { action: "resume-checkpoint", reason: "Resume from the retained stage" } as const;
      }
    case "blocked-verification":
      if (input.trigger === "background")
        return {
          action: "wait",
          reason: "Blocked verification requires an explicit control or authorized correction",
        } as const;
      if (input.trigger === "resume")
        return {
          action: "resume-checkpoint",
          reason: "Resume preserves existing evidence",
        } as const;
      const evidence = input.evidence;
      const condition = evidence.incompleteSpec
        ? "incomplete-spec"
        : evidence.failedReview
          ? evidence.scopeConflict
            ? "scope-conflict"
            : "failed-review"
          : evidence.suppliedCorrection
            ? "supplied-correction"
            : "unchanged";
      switch (condition) {
        case "incomplete-spec":
          return {
            action: "retry-checks",
            reason: "Complete specification verification for the approved change",
          } as const;
        case "scope-conflict":
          return {
            action: "refuse",
            code: "REVIEW_SCOPE_DECISION",
            reason:
              "Resolve the Review scope conflict before retrying; use replan for changed requirements or revise the short scope",
          } as const;
        case "failed-review":
        case "supplied-correction":
          return {
            action: "retry-apply",
            reason: "Invalidate old checks and Review before a corrected candidate",
          } as const;
        case "unchanged":
          return { action: "resume-checkpoint", reason: "Resume from the retained stage" } as const;
      }
  }
}
