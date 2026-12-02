import { resolveCommit, resolveTree } from "../git/object-resolution.ts";
import { Effect } from "effect";
import { type Commit, Fingerprint } from "@abracode/contracts/identities";
import { CrewError, type Execution } from "../domain.ts";
import type { Git } from "../git/repository.ts";
import { sha256 } from "../digest.ts";

/** A candidate ref is immutable across review, repairs and controller restarts. */
export const candidateRef = (session: string) => "refs/abra/candidates/" + session;
export const candidateFingerprint = (head: Commit) => Fingerprint.make(sha256(head));
export const submittedContent = Effect.fn("Sandbox.submittedContent")(function* (
  git: Git,
  e: Execution,
) {
  const candidate = e.sandbox_actor?.candidate;
  if (
    !candidate ||
    !e.object_directory ||
    candidate.assignment.execution_id !== e.execution_id ||
    candidate.assignment.issue_id !== e.issue_id ||
    candidate.scope !== e.plan_fingerprint
  )
    return yield* new CrewError(
      "SANDBOX_CANDIDATE",
      "Missing submitted content for the approved assignment",
    );
  const ref = candidateRef(candidate.assignment.session_id);
  const head = yield* resolveCommit(git, e.object_directory, ref);
  if (head !== candidate.head)
    return yield* new CrewError("SANDBOX_CANDIDATE", "The retained Git ref has a different head");
  const tree = yield* resolveTree(git, e.object_directory, head);
  return { head, tree, fingerprint: candidateFingerprint(head) };
});

export const contentFingerprint = (git: Git, e: Execution) =>
  submittedContent(git, e).pipe(Effect.map((c) => c.fingerprint));
