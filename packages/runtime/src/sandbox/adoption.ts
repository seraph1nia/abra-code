import { assertLegacyBrowserContent } from "./browser-evidence.ts";
import { assignmentRoutes } from "./assignments.ts";
import { Candidate, SubmittedCandidate } from "@abracode/contracts/workflow/worker-channel";
import { candidateRef } from "./objects.ts";
import { checkCandidatePlan } from "../git/approved-artifacts.ts";
import { Effect } from "effect";
import { Commit, type GitTree } from "@abracode/contracts/identities";
import { WorkerAssignment } from "@abracode/contracts/workflow/worker-report";
import { git, storeBundle, temporaryGit } from "@abracode/agents/git-transfer";
import { CrewError, type Execution } from "../domain.ts";
import type { Records } from "../storage/store.ts";
import { assertAssignment } from "./report-receipts.ts";
import { tryDomainValue } from "../effect.ts";
import { canonicalJSON } from "../presentation/identity.ts";

// Canonical protocol members; submitted metadata stays optional only on the plain candidate branch.
type OfferedCandidate = typeof Candidate.Type | typeof SubmittedCandidate.Type;
const adoptionIO = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (error) =>
      error instanceof CrewError
        ? error
        : new CrewError("SANDBOX_ADOPTION", "Git rejected the submitted candidate"),
  });
export function importBundle(root: string, base: Commit, offered: { head: Commit; data: string }) {
  return adoptionIO(() =>
    temporaryGit(async (stage) => {
      await git(stage, "init", "--bare", "-q");
      await git(stage, "fetch", "--no-tags", root, base);
      const file = await storeBundle(stage, offered.data);
      if ((await git(stage, "bundle", "list-heads", file)) !== offered.head + " HEAD")
        throw Error("Unexpected bundle head");
      await git(stage, "bundle", "verify", file);
      await git(
        stage,
        "-c",
        "fetch.fsckObjects=true",
        "fetch",
        "--no-tags",
        file,
        "HEAD:refs/heads/candidate",
      );
      await git(stage, "merge-base", "--is-ancestor", base, offered.head);
      await git(stage, "fsck", "--strict", "--no-reflogs", offered.head);
      await git(root, "fetch", "--no-tags", "--no-write-fetch-head", stage, offered.head);
    }),
  );
}
export const adoptCandidate = Effect.fn("Sandbox.adoptCandidate")(function* (
  records: Records,
  e: Execution,
  assignment: WorkerAssignment,
  receive: () => Effect.Effect<OfferedCandidate, CrewError>,
  source?: { head: Commit; tree: GitTree },
) {
  if (
    !e.object_directory ||
    !e.branch ||
    !e.base_commit ||
    (!e.scope && !(source && e.workflow_policy === "full-openspec" && e.plan_fingerprint)) ||
    !e.sandbox_actor
  )
    return yield* new CrewError(
      "SANDBOX_ADOPTION",
      "Missing approved source or retained object repository",
    );
  const root = e.object_directory;
  const base = source?.head ?? e.base_commit;
  const scope = e.scope?.fingerprint ?? e.plan_fingerprint!;
  const validate = () =>
    Effect.gen(function* () {
      const current = yield* records.ownedSnapshot(e);
      yield* tryDomainValue(assertAssignment, current, assignment);
      if (
        current.scope?.fingerprint !== e.scope?.fingerprint ||
        current.plan_fingerprint !== scope ||
        current.base_commit !== e.base_commit ||
        current.object_directory !== e.object_directory
      )
        return yield* new CrewError(
          "SANDBOX_ADOPTION",
          "Candidate scope, base or assigned object repository changed",
        );
      return current;
    });
  let current = yield* validate();
  let candidate = current.sandbox_actor?.candidate;
  if (!candidate) {
    const offered = yield* receive();
    if (
      canonicalJSON(offered.assignment) !== canonicalJSON(assignment) ||
      offered.base !== base ||
      offered.head === base
    )
      return yield* new CrewError(
        "SANDBOX_ADOPTION",
        "Candidate belongs to another base or assignment",
      );
    yield* importBundle(root, base, offered);
    yield* adoptionIO(async () => {
      await assertLegacyBrowserContent(
        root,
        base,
        offered.head,
        assignmentRoutes(e).map((r) => r.assignment),
      );
      for (const round of e.rounds ?? []) {
        if (
          round.archive_path &&
          (await git(
            root,
            "--literal-pathspecs",
            "diff",
            "--name-only",
            round.starting_head,
            offered.head,
            "--",
            round.archive_path,
          ))
        )
          throw Error("Candidate changed a prior archived plan");
      }
    });
    current = yield* validate();
    if (e.workflow_policy === "full-openspec") {
      const spec = "spec" in offered ? offered.spec : undefined;
      const archive = "archive" in offered ? offered.archive : undefined;
      const implementation = "implementation" in offered ? offered.implementation : undefined;
      if (
        !source ||
        !spec ||
        !archive ||
        !implementation ||
        !e.actor_spec ||
        spec.binding.hash !== e.actor_spec.binding.hash ||
        spec.status.changeName !== e.openspec_change ||
        spec.apply.state !== "all_done" ||
        !spec.apply.tasks.length ||
        !spec.validation?.summary.totals.passed ||
        spec.validation.summary.totals.failed ||
        !/^openspec\/changes\/archive\/\d{4}-\d{2}-\d{2}-/.test(archive) ||
        archive.slice("openspec/changes/archive/YYYY-MM-DD-".length) !== e.openspec_change
      )
        return yield* new CrewError(
          "SANDBOX_ADOPTION",
          "Missing validated archive for the approved change",
        );
      yield* adoptionIO(async () => {
        await git(root, "merge-base", "--is-ancestor", base, implementation);
        await git(root, "merge-base", "--is-ancestor", implementation, offered.head);
        await checkCandidatePlan(root, source.tree, implementation, e.openspec_change);
        const active = "openspec/changes/" + e.openspec_change;
        if (
          (await git(root, "ls-tree", offered.head, "--", active)) ||
          (await git(root, "rev-parse", implementation + ":" + active)) !==
            (await git(root, "rev-parse", offered.head + ":" + archive))
        )
          throw Error("Archived plan differs from the implementation");
        const paths = (
          await git(root, "diff", "--no-renames", "--name-only", "-z", implementation, offered.head)
        )
          .split("\0")
          .filter(Boolean);
        if (
          paths.some(
            (p) =>
              ![active, archive, "openspec/specs"].some((prefix) => p.startsWith(prefix + "/")),
          )
        )
          throw Error("Archiving changed unrelated files");
      });
    }
    yield* adoptionIO(async () => {
      const ref = candidateRef(assignment.session_id);
      const prior = await git(root, "for-each-ref", "--format=%(objectname)", ref);
      if (prior !== offered.head) await git(root, "update-ref", ref, offered.head, "");
    });
    candidate = { base, head: offered.head, scope, assignment };
    yield* records.commitOwned(current, (latest) => ({
      ...("spec" in offered && { actor_spec: offered.spec, archive_path: offered.archive }),
      sandbox_actor: { ...latest.sandbox_actor!, candidate },
    }));
  }
  if (
    candidate.scope !== scope ||
    canonicalJSON(candidate.assignment) !== canonicalJSON(assignment) ||
    candidate.base !== base
  )
    return yield* new CrewError(
      "SANDBOX_ADOPTION",
      "Retained candidate no longer matches approval",
    );
  return yield* validate();
});
