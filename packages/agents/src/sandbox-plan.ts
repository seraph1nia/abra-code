import { PlanPatch } from "@abracode/contracts/workflow/worker-channel";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ChangeName, GitTree } from "@abracode/contracts/identities";
import { checkedCommit, git, temporaryGit } from "./sandbox-git.ts";

const run = promisify(execFile);
export { PlanPatch } from "@abracode/contracts/workflow/worker-channel";
type Patch = typeof PlanPatch.Type;

async function privateIndex(root: string, index: string, ...args: string[]) {
  return (
    await run("git", ["-c", "core.hooksPath=/dev/null", ...args], {
      cwd: root,
      env: { ...process.env, GIT_INDEX_FILE: index },
      maxBuffer: 4 * 1024 * 1024,
      timeout: 60000,
    })
  ).stdout;
}

export async function workingTree(root: string) {
  return temporaryGit(async (temp) => {
    const index = join(temp, "index");
    await privateIndex(root, index, "read-tree", "HEAD");
    await privateIndex(root, index, "add", "-A");
    return GitTree.make((await privateIndex(root, index, "write-tree")).trim());
  });
}

async function assertPlanDelta(
  root: string,
  before: string,
  after: string,
  change: ChangeName,
  includeMetadata: boolean,
) {
  const prefix = "openspec/changes/" + ChangeName.make(change) + "/";
  const records = (
    await git(
      root,
      "diff",
      "--raw",
      "--no-renames",
      "-z",
      checkedCommit(before),
      checkedCommit(after),
    )
  ).split("\0");
  for (let i = 0; records[i]; i += 2) {
    const path = records[i + 1];
    if (
      !/^:(?:000000|100644) (?:000000|100644) /.test(records[i]) ||
      !path?.startsWith(prefix) ||
      (!includeMetadata && path === prefix + ".openspec.yaml") ||
      path.split("/").some((p) => p.toLowerCase() === ".git")
    )
      throw Error("Explore changed a file outside the assigned planning artifacts");
  }
}

export async function capturePlan(
  root: string,
  before: string,
  change: ChangeName,
  includeMetadata = false,
): Promise<Patch> {
  const after = await workingTree(root);
  await assertPlanDelta(root, before, after, change, includeMetadata);
  const result = await run(
    "git",
    [
      "diff",
      "--binary",
      "--full-index",
      "--no-ext-diff",
      "--no-textconv",
      "--no-renames",
      before,
      after,
    ],
    {
      cwd: root,
      maxBuffer: 4 * 1024 * 1024,
      timeout: 60000,
    },
  );
  return { before: GitTree.make(before), after, patch: result.stdout };
}

/** Check the exact base and reconstructed tree in a private index before touching project files. */
export async function installPlan(
  root: string,
  delta: Patch,
  change: ChangeName,
  includeMetadata = false,
) {
  const actual = await workingTree(root);
  if (actual === delta.after) return;
  if (actual !== delta.before) throw Error("The planning checkout changed after admission");
  await temporaryGit(async (temp) => {
    const file = join(temp, "plan.patch"),
      index = join(temp, "index");
    await writeFile(file, delta.patch, { mode: 0o600 });
    await privateIndex(root, index, "read-tree", delta.before);
    await privateIndex(root, index, "apply", "--cached", "--binary", file);
    const tree = (await privateIndex(root, index, "write-tree")).trim();
    if (tree !== delta.after) throw Error("Unexpected planning tree");
    await assertPlanDelta(root, actual, tree, change, includeMetadata);
    await git(root, "apply", "--binary", "--whitespace=nowarn", file);
    if ((await workingTree(root)) !== tree) throw Error("Planning checkout changed during import");
  });
}

/** Retain the exact reviewed Explore delta using a private index in the controller's bare repository. */
export async function retainPlan(root: string, delta: Patch, change: ChangeName, session: string) {
  await temporaryGit(async (temp) => {
    const index = join(temp, "index");
    await privateIndex(root, index, "read-tree", delta.before);
    if (delta.patch) {
      const file = join(temp, "plan.patch");
      await writeFile(file, delta.patch, { mode: 0o600 });
      await privateIndex(root, index, "apply", "--cached", "--binary", file);
    }
    const tree = (await privateIndex(root, index, "write-tree")).trim();
    if (tree !== delta.after) throw Error("Planning patch differs from the reported tree");
    await assertPlanDelta(root, delta.before, tree, change, true);
    const ref = "refs/abra/plans/" + session;
    if ((await git(root, "for-each-ref", "--format=%(objectname)", ref)) !== tree)
      await git(root, "update-ref", ref, tree, "");
  });
}
