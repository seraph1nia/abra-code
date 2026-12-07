import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { decideVerificationContinuation as decide } from "../../src/workflow/verification-continuation.ts";

test("Retry alone selects a new correction and background leaves blocked Review waiting", () => {
  for (const [evidence, retry] of [
    [{ failedReview: true }, "retry-apply"],
    [{ failedReview: true, scopeConflict: true }, "refuse"],
    [{ incompleteSpec: true }, "retry-checks"],
    [{ suppliedCorrection: true }, "retry-apply"],
    [{}, "resume-checkpoint"],
  ] as const) {
    assert.equal(
      decide({ stage: "blocked-verification", trigger: "retry", evidence }).action,
      retry,
    );
    assert.equal(
      decide({ stage: "blocked-verification", trigger: "resume", evidence }).action,
      "resume-checkpoint",
    );
    assert.equal(
      decide({ stage: "blocked-verification", trigger: "background", evidence }).action,
      "wait",
    );
  }
});

test("no verification trigger promotes incomplete or obsolete Review evidence", () => {
  const valid = {
    review: "passed",
    completedReview: true,
    currentContent: true,
    completeSpec: true,
    currentChecks: true,
  } as const;
  for (const trigger of ["advance", "resume", "retry", "background"] as const) {
    for (const [evidence, code] of [
      [{ ...valid, review: "missing" }, "REVIEW_MISSING"],
      [{ ...valid, currentContent: false }, "REVIEW_FAILED"],
      [{ ...valid, completeSpec: false }, "SPEC_VERIFICATION_REQUIRED"],
      [{ ...valid, currentChecks: false }, "VERIFICATION_STALE"],
    ] as const) {
      const decision = decide({ stage: "review-result", trigger, evidence });
      assert.equal(decision.action, "refuse");
      assert.equal(decision.action === "refuse" && decision.code, code);
    }
    assert.equal(decide({ stage: "review-result", trigger, evidence: valid }).action, "archive");
  }
});
