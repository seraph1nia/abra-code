import { checkCandidatePlan } from "../git/approved-artifacts.ts";
import { Effect, Schema } from "effect";
import { workingTree } from "@abracode/agents/sandbox-plan";
import { Commit, type GitTree } from "@abracode/contracts/identities";
import { WorkerAssignment } from "@abracode/contracts/workflow/worker-report";
import { git, storeBundle, temporaryGit } from "@abracode/agents/sandbox-git";
import { decode } from "../decode.ts";
import { CrewError, type Execution } from "../domain.ts";
import { directoryIdentity, sameDirectory } from "../git/retirement.ts";
import type { Records } from "../storage/store.ts";
import { assertAssignment } from "./report-receipts.ts";
import { tryDomainValue } from "../effect.ts";
import { canonicalJSON } from "../presentation/identity.ts";

const Candidate = Schema.Struct({
  base: Commit,
  head: Commit,
  assignment: WorkerAssignment,
  data: Schema.String.check(Schema.isMaxLength(89478488)),
});
const adoptionIO = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (error) =>
      error instanceof CrewError
        ? error
        : new CrewError(
            "SANDBOX_ADOPTION",
            "Git rejected the sandbox candidate or the owned worktree changed",
          ),
  });
export const adoptCandidate = Effect.fn("Sandbox.adoptCandidate")(function* (
  records: Records,
  e: Execution,
  assignment: WorkerAssignment,
  receive: () => Effect.Effect<unknown, CrewError>,
  source?: { head: Commit; tree: GitTree },
) {
  if (
    !e.worktree_directory ||
    !e.worktree_identity ||
    !e.branch ||
    !e.base_commit ||
    (!e.scope && !(source && e.workflow_policy === "full-openspec" && e.plan_fingerprint)) ||
    !e.sandbox_actor
  )
    return yield* new CrewError(
      "SANDBOX_ADOPTION",
      "Missing approved source or owned worktree identity",
    );
  const {
    worktree_directory: root,

    branch,

    worktree_identity: owned,
  } = e;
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
        !sameDirectory(owned, yield* directoryIdentity(root)) ||
        (yield* adoptionIO(() => git(root, "symbolic-ref", "--short", "HEAD"))) !== branch
      )
        return yield* new CrewError(
          "SANDBOX_ADOPTION",
          "Candidate scope, base or worktree ownership has changed",
        );
      return current;
    });
  let current = yield* validate();
  let candidate = current.sandbox_actor?.candidate;
  if (!candidate) {
    const offered = yield* decode(Candidate, yield* receive(), "Sandbox Git candidate");
    if (
      canonicalJSON(offered.assignment) !== canonicalJSON(assignment) ||
      offered.base !== base ||
      offered.head === base
    )
      return yield* new CrewError(
        "SANDBOX_ADOPTION",
        "Candidate belongs to another base or assignment",
      );
    yield* adoptionIO(() =>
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
    current = yield* validate();
    candidate = { base, head: offered.head, scope, assignment };
    yield* records.commitOwned(current, {
      sandbox_actor: { ...current.sandbox_actor!, candidate },
    });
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
  const head = candidate.head;
  yield* validate();
  yield* adoptionIO(async () => {
    if (source && e.workflow_policy === "full-openspec")
      await checkCandidatePlan(root, source.tree, head, e.openspec_change);
    const actual = await git(root, "rev-parse", "HEAD");
    if (actual !== head) {
      if (actual !== base) throw Error("Unexpected local revision");
      if (source && e.workflow_policy === "full-openspec") {
        const desired = await git(root, "rev-parse", head + "^{tree}");
        const index = await git(root, "write-tree");
        const tree = await workingTree(root);
        if (index === source.tree && tree === source.tree)
          await git(root, "read-tree", "-m", "-u", source.tree, head);
        else if (index !== desired || tree !== desired)
          throw Error("Approved planning checkout changed during Apply");
        await git(root, "update-ref", "HEAD", head, base);
      } else {
        if (await git(root, "status", "--porcelain=v1", "--untracked-files=all"))
          throw Error("Unexpected edits");
        await git(
          root,
          "-c",
          "merge.autoStash=false",
          "merge",
          "--ff-only",
          "--no-overwrite-ignore",
          head,
        );
      }
    }
    if (
      (await git(root, "rev-parse", "HEAD")) !== head ||
      (await git(root, "status", "--porcelain=v1", "--untracked-files=all"))
    )
      throw Error("Worktree differs from candidate");
  });
  return yield* validate();
});
