import { WorkflowError } from "../../errors.ts";
import { Effect } from "effect";
import { type Execution } from "../../domain.ts";
import { RelativePath } from "@abracode/contracts/identities";
import { resolveCommit } from "../../git/object-resolution.ts";
import type { Git } from "../../git/repository.ts";
import { documentLimit } from "./documents.ts";
import type { CheckpointEvidence } from "../authorization.ts";

/** Read retained blobs, never a replacement working-tree file or a symbolic-link target. */
export const archivedPlans = Effect.fn("Visibility.archivedPlans")(function* (
  git: Pick<Git, "run">,
  execution: Execution,
) {
  const archive =
    execution.archive_path ??
    (execution.approved_plan_tree ? "openspec/changes/" + execution.openspec_change : undefined);
  const revision = execution.delivered_commit ?? execution.sandbox_actor?.candidate?.head;
  if (!archive || !(revision || execution.approved_plan_tree))
    return yield* new WorkflowError(
      "DOCUMENT_UNAVAILABLE",
      "Planning documents are available after Explore submits its plan.",
    );
  const prefix = "openspec/changes/archive/";
  const name = archive.slice(prefix.length);
  if (
    execution.archive_path &&
    (!archive.startsWith(prefix) ||
      name.includes("/") ||
      !/^\d{4}-\d{2}-\d{2}-/.test(name) ||
      !name.endsWith(`-${execution.openspec_change}`))
  )
    return yield* new WorkflowError("SPEC_PATH", "Archive does not belong to the retained change.");
  const directory = execution.object_directory;
  if (!directory)
    return yield* new WorkflowError(
      "DOCUMENT_UNAVAILABLE",
      "The issue has no retained object repository.",
    );
  const commit = revision
    ? yield* resolveCommit(git, directory, revision, "Archived planning commit")
    : undefined;
  const tree = yield* git.run(
    directory,
    [
      "--literal-pathspecs",
      "ls-tree",
      "-r",
      "-z",
      commit ?? execution.approved_plan_tree!,
      "--",
      archive,
    ],
    { trim: false, max_output_bytes: 128 * 1024 },
  );
  const entries = tree
    .split("\0")
    .filter(Boolean)
    .flatMap((line) => {
      const match = /^(100644|100755) blob ([a-f0-9]+)\t([\s\S]+)$/.exec(line);
      if (!match || !match[3].startsWith(`${archive}/`)) return [];
      const path = match[3].slice(archive.length + 1);
      if (
        !path.endsWith(".md") ||
        path.split("/").length > 9 ||
        path.split("/").some((part) => !part || part === "." || part === "..")
      )
        return [];
      return [{ path: RelativePath.make(path), object: match[2] }];
    })
    .sort((a, b) => a.path.localeCompare(b.path));
  if (!entries.length)
    return yield* new WorkflowError(
      "DOCUMENT_UNAVAILABLE",
      "No regular Markdown planning documents exist at the retained archive/commit.",
    );
  const retained = entries.slice(0, 100);
  return {
    paths: retained.map((entry) => entry.path),
    commit,
    limited: entries.length > retained.length,
    read: (path: RelativePath) =>
      Effect.gen(function* () {
        const entry = retained.find((entry) => entry.path === path);
        if (!entry)
          return yield* new WorkflowError(
            "SPEC_PATH",
            "Select a document from the retained archive.",
          );
        const bytes = Number(yield* git.run(directory, ["cat-file", "-s", entry.object]));
        if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > documentLimit)
          return yield* new WorkflowError(
            "DOCUMENT_UNAVAILABLE",
            "Archived planning document exceeds the 64 KiB preview limit.",
          );
        return yield* git.run(directory, ["cat-file", "blob", entry.object], {
          trim: false,
          max_output_bytes: documentLimit,
        });
      }),
  };
});

/** The outcome links to the same retained documents that the Plan tab can open. */
export const approvedPlanAvailable = Effect.fn("Visibility.approvedPlanAvailable")(
  function* (git: Git, checkpoints: CheckpointEvidence, e: Execution) {
    if (
      e.workflow_policy !== "full-openspec" ||
      e.scope?.contract.acceptance.length ||
      !e.plan_fingerprint ||
      checkpoints.status(e, "plan") !== "approved"
    )
      return false;
    const fingerprint = yield* checkpoints.plan(e);
    if (fingerprint !== e.plan_fingerprint) return false;
    return yield* Effect.isSuccess(archivedPlans(git, e));
  },
  Effect.orElseSucceed(() => false),
);
