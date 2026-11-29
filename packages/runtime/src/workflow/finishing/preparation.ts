import { Effect } from "effect";
import { submittedContent } from "../../sandbox/objects.ts";
import { WorkflowError } from "../../errors.ts";
import type { Execution, Project } from "../../domain.ts";
import type { Git } from "../../git/repository.ts";
import type { Obligations } from "../obligations.ts";
import type { WorkerSessions } from "../sessions.ts";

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
      const candidate = yield* submittedContent(this.c.git, e);
      if (
        e.delivered_commit !== candidate.head ||
        e.finishing?.publication?.commit !== candidate.head ||
        e.finishing.publication.archived_tree !== candidate.tree ||
        e.review_receipt?.head !== candidate.head ||
        e.review_receipt.fingerprint !== candidate.fingerprint ||
        !e.review_receipt.passed ||
        e.sandbox_checks?.head !== candidate.head ||
        e.verification_receipt?.fingerprint !== candidate.fingerprint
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
