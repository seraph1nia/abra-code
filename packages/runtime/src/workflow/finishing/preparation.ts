import { verifiedEvidence } from "../evidence.ts";
import { Effect } from "effect";
import { submittedContent } from "../../sandbox/objects.ts";
import { WorkflowError } from "../../errors.ts";
import type { Execution, Project } from "../../domain.ts";
import type { Git } from "../../git/repository.ts";
import type { Obligations } from "../obligations.ts";
import type { WorkerSessions } from "../sessions.ts";
import { verificationCommand } from "../../config/contracts.ts";
import { canonicalJSON } from "../../presentation/identity.ts";

/** Fresh content consistency, never permission to archive, publish or merge. */
export const verifiedCandidate = Effect.fn("Finishing.verifiedCandidate")(function* (
  git: Git,
  e: Execution,
  code = "VERIFICATION_STALE",
) {
  const candidate = yield* submittedContent(git, e);
  const check = e.sandbox_checks,
    verification = e.verification_receipt,
    review = e.review_receipt;
  const commands = e.configuration_snapshot?.sandbox_checks ?? verification?.commands;
  if (
    (e.verifier_custody && e.verifier_custody.state !== "retired") ||
    !commands?.length ||
    !verification ||
    !check ||
    !review ||
    verification.fingerprint !== candidate.fingerprint ||
    canonicalJSON(verification.commands) !== canonicalJSON(commands) ||
    check.head !== candidate.head ||
    !check.retired ||
    check.results.length !== commands.length ||
    check.results.some(
      (r, i) =>
        r.index !== i ||
        r.command !== verificationCommand(commands[i]).argv.join(" ") ||
        r.exit !== 0 ||
        r.timed_out ||
        r.overflow ||
        r.mutated,
    ) ||
    review.head !== candidate.head ||
    review.fingerprint !== candidate.fingerprint ||
    !review.passed ||
    review.session_id !== e.review_session_id ||
    review.session_id === e.sandbox_actor?.candidate?.assignment.session_id
  )
    return yield* new WorkflowError(
      code,
      "Complete successful checks, retired verifier and independent Review must identify the same candidate and Review session",
    );
  return candidate;
});

export class Finishing {
  constructor(private c: { git: Git; sessions: WorkerSessions; obligations: Obligations }) {}
  prepare = Effect.fn("Finishing.prepare")({ self: this }, function* (e: Execution, p: Project) {
    if (e.stop_status) return { execution: e, ready: false };
    yield* this.c.sessions.idle(e);
    return yield* this.preflight(e, p);
  });
  preflight = Effect.fn("Finishing.preflight")(
    { self: this },
    function* (e: Execution, p: Project) {
      yield* this.c.git.validate(p);
      const candidate = yield* verifiedCandidate(this.c.git, e, "DELIVERY_CHANGED");
      const evidence = yield* verifiedEvidence(e);
      if (
        e.archived_tree !== candidate.tree ||
        e.delivered_commit !== candidate.head ||
        e.finishing?.publication?.commit !== candidate.head ||
        e.finishing.publication.archived_tree !== candidate.tree ||
        e.finishing.publication.verification !== candidate.fingerprint ||
        e.finishing.publication.review !== candidate.fingerprint ||
        e.finishing.publication.review_session !== evidence.review_receipt.session_id
      )
        return yield* new WorkflowError(
          "DELIVERY_CHANGED",
          "The publication, checks and independent Review must identify the same candidate",
        );
      const obligations = yield* this.c.obligations.recheck(e);
      return { execution: obligations.execution, ready: !obligations.blocked };
    },
  );
}
