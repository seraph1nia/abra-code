import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import {
  Commit,
  Fingerprint,
  SessionId,
  OperationId,
  GitTree,
  timestampAt,
  IssueId,
} from "@abracode/contracts/identities";
import { coverageDescription } from "@abracode/contracts/visibility/document-contracts";
import { candidateFingerprint } from "../../src/sandbox/objects.ts";
import { revisionEvidence } from "../../src/visibility/revision-evidence.ts";
import { captureReportSnapshot } from "../../src/reporting/report-snapshot.ts";
import { capturePlanBrief } from "../../src/openspec/plan-brief.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { fixture } from "../fixtures.ts";
import { run } from "../effects.ts";

test("a replacement identifies each receipt independently and freezes its evidence", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const a = Commit.make("a".repeat(40)),
    b = Commit.make("b".repeat(40));
  const issue_id = IssueId.make("revision-test");
  f.seed.named(issue_id);
  const review = SessionId.make("ses_review");
  const { execution } = await retainedExecution({ issue_id });
  const e = {
    ...execution,
    delivered_commit: b,
    finishing: {
      schema_version: 1 as const,
      publication: {
        schema_version: 1 as const,
        generation: 0,
        commit: b,
        at: timestampAt(0),
        archived_tree: GitTree.make("d".repeat(40)),
        operation_id: OperationId.make("publish-b"),
        verification: candidateFingerprint(b),
        review: candidateFingerprint(b),
        review_session: review,
        destination: { kind: "correction" as const, predecessor: a },
      },
    },
    verification_receipt: {
      at: timestampAt(0),
      fingerprint: candidateFingerprint(a),
      commands: [["pnpm", "check"]],
    },
    review_receipt: {
      fingerprint: candidateFingerprint(a),
      head: a,
      session_id: review,
      findings: "Verified revision A",
      passed: true,
    },
  };
  const capture = await run(captureReportSnapshot(f.work, e));
  assert.equal(capture.handoff?.previous, a);
  assert.equal(capture.handoff?.revision, b);
  assert.match(capture.handoff!.verification, /predecessor/);
  assert.match(capture.handoff!.review, /predecessor.*Verified revision A/);
  assert.deepEqual(capture.diagrams, []);
  const currentChecks = {
    ...e,
    verification_receipt: { ...e.verification_receipt, fingerprint: candidateFingerprint(b) },
  };
  assert.equal(revisionEvidence(currentChecks, b).verification?.match, "target");
  assert.equal(revisionEvidence(currentChecks, b).review?.match, "previous");
  assert.equal(revisionEvidence({ ...e, review_receipt: undefined }, b).review, undefined);
  assert.match(
    coverageDescription(
      revisionEvidence({ ...e, verification_receipt: undefined }, b).verification,
    ),
    /No receipt/,
  );
  assert.equal(
    revisionEvidence(
      {
        ...e,
        review_receipt: {
          ...e.review_receipt,
          head: undefined,
          fingerprint: Fingerprint.make("unmatched"),
        },
      },
      b,
    ).review?.match,
    "unknown",
  );
  assert.equal(
    revisionEvidence(
      {
        ...e,
        review_receipt: { ...e.review_receipt, head: b, fingerprint: candidateFingerprint(b) },
      },
      b,
    ).review?.match,
    "target",
  );
});

test("differing fingerprints with identical plan excerpts disclose the comparison limit", () => {
  const text = "## Recommendation\nKeep the current interface.";
  const first = capturePlanBrief(Fingerprint.make("first"), text, undefined, false);
  const second = capturePlanBrief(Fingerprint.make("second"), text, first, true);
  assert.equal(second.previous, first.fingerprint);
  assert.match(second.changes!, /identify no specific difference/);
  assert.equal(
    capturePlanBrief(Fingerprint.make("third"), text, undefined, true).previous,
    undefined,
  );
});
