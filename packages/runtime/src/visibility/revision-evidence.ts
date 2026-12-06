import type { RevisionEvidence } from "@abracode/contracts/visibility/document-contracts";
import { candidateFingerprint } from "../sandbox/objects.ts";
import type { Commit, Fingerprint } from "@abracode/contracts/identities";
import type { Execution } from "../domain.ts";

/** Match each independent receipt to its own head or the controller's publication binding. */
type RevisionRecord = Pick<
  Execution,
  | "finishing"
  | "delivered_commit"
  | "rounds"
  | "review_receipt"
  | "verification_receipt"
  | "check_history"
  | "pull_request_reference"
>;
export function revisionEvidence(e: RevisionRecord, target: Commit): RevisionEvidence {
  const publication = e.finishing?.publication;
  const bound = publication?.commit === target ? publication : undefined;
  const destination = bound?.destination;
  const previous = destination
    ? destination.kind === "initial"
      ? undefined
      : destination.predecessor
    : e.delivered_commit === target
      ? e.rounds?.at(-1)?.prior_delivered_commit
      : undefined;
  const review = e.review_receipt;
  function classify(
    fingerprint: Fingerprint,
    receiptHead: Commit | undefined,
    published: Fingerprint | undefined,
  ): NonNullable<RevisionEvidence["verification"]>["match"] {
    if (receiptHead)
      return receiptHead === target ? "target" : receiptHead === previous ? "previous" : "other";
    if (fingerprint === published || fingerprint === candidateFingerprint(target)) return "target";
    if (previous && fingerprint === candidateFingerprint(previous)) return "previous";
    return "unknown";
  }
  const receipt = e.verification_receipt;
  const checks = [...(e.check_history ?? []), ...(receipt ? [receipt] : [])].filter(
    (r) => r.commands.length,
  );
  const rows = checks.map((r) => ({
    fingerprint: r.fingerprint,
    match: classify(r.fingerprint, undefined, bound?.verification),
    passed: true,
  }));
  const verification =
    rows.findLast((r) => r.match === "target") ??
    rows.findLast((r) => r.match === "previous") ??
    rows.at(-1);
  const repository = e.pull_request_reference?.match(
    /^(https:\/\/github\.com\/[\w.-]+\/[\w.-]+)\/pull\/\d+\/?$/i,
  )?.[1];
  return {
    target,
    previous,
    initial: destination?.kind === "initial",
    comparison_url:
      repository && previous ? repository + "/compare/" + previous + "..." + target : undefined,
    verification,
    review: review && {
      fingerprint: review.fingerprint,
      match: classify(
        review.fingerprint,
        review.head,
        bound?.review_session === review.session_id ? bound.review : undefined,
      ),
      passed: review.passed,
      finding: review.findings,
    },
  };
}
