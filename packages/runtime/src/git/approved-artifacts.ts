import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { basename } from "node:path";
import { git } from "@abracode/agents/sandbox-git";
import type { ChangeName, Commit, GitTree } from "@abracode/contracts/identities";
import { CrewError } from "../domain.ts";

export const approvedArtifactText = (name: string, text: string) =>
  name === "tasks.md" ? text.replace(/\[[xX ]\]/g, "[ ]") : text;

/** Compare approved artifacts before a remote commit can change the controller's worktree. */
export async function checkCandidatePlan(
  root: string,
  before: GitTree,
  after: Commit,
  change: ChangeName,
) {
  const diff = (
    await git(
      root,
      "diff",
      "--raw",
      "--no-abbrev",
      "--no-renames",
      "-z",
      before,
      after,
      "--",
      "openspec/changes/" + change,
    )
  ).split("\0");
  const blob = async (oid: string) =>
    (
      await promisify(execFile)("git", ["cat-file", "blob", oid], {
        cwd: root,
        timeout: 30000,
        maxBuffer: 4 * 1024 * 1024,
      })
    ).stdout;
  for (let index = 0; diff[index]; index += 2) {
    const name = basename(diff[index + 1]);
    const fields = diff[index].split(" ");
    if (
      name !== "tasks.md" ||
      fields[0] !== ":100644" ||
      fields[1] !== "100644" ||
      fields[4] !== "M" ||
      approvedArtifactText(name, await blob(fields[2])) !==
        approvedArtifactText(name, await blob(fields[3]))
    )
      throw new CrewError(
        "PLAN_CHANGED",
        "The sandbox candidate edits approved planning content outside the task checkboxes",
      );
  }
}
