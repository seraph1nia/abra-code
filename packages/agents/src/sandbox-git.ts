import { Commit } from "@abracode/contracts/identities";
import { join } from "node:path";
import { git, temporaryGit, checkedCommit, storeBundle, readBundle } from "./git-transfer.ts";
import { workingTree } from "./plan-transfer.ts";
export { git, temporaryGit, checkedCommit, storeBundle, sourceBundle } from "./git-transfer.ts";
/** Read-only role acceptance includes the real index; a private working tree alone misses staged-only changes. */
export async function inspectWorkspace(
  cwd: string,
  base: string,
  expected?: string,
  checkIndex = false,
) {
  const head = await git(cwd, "rev-parse", "HEAD");
  const tree = await workingTree(cwd);
  const target = expected ?? (await git(cwd, "rev-parse", checkedCommit(base) + "^{tree}"));
  if (checkIndex)
    return {
      tree,
      clean:
        head === base &&
        tree === target &&
        !(await git(cwd, "status", "--porcelain=v1", "--untracked-files=all")),
    };
  if (head !== base) throw Error("Issue checkout differs from assigned revision");
  if (tree !== target) throw Error("Unaccounted changes in the issue checkout");
  return { tree };
}
export async function checkoutSource(cwd: string, base: string, data: string, previous?: string) {
  checkedCommit(base);
  await git(cwd, "init", "-q");
  await git(cwd, "config", "--local", "user.name", "AbraCode");
  await git(cwd, "config", "--local", "user.email", "worker@localhost");
  const head = await git(cwd, "rev-parse", "--verify", "HEAD").catch(() => "");
  if (head === base) return;
  if (
    head &&
    (head !== previous || (await git(cwd, "status", "--porcelain=v1", "--untracked-files=all")))
  )
    throw Error("Actor checkout already belongs to another revision or contains local changes");
  if (previous && !head) throw Error("Missing retained actor checkout");
  await temporaryGit(async (root) => {
    const file = await storeBundle(root, data);
    await git(cwd, "bundle", "verify", file);
    await git(cwd, "fetch", "--no-tags", file, "refs/heads/approved");
    if ((await git(cwd, "rev-parse", "FETCH_HEAD")) !== base)
      throw Error("Source differs from approved revision");
    await git(cwd, "checkout", "--detach", "--no-overwrite-ignore", base);
  });
}
export async function candidateBundle(cwd: string, base: string) {
  checkedCommit(base);
  await git(cwd, "merge-base", "--is-ancestor", base, "HEAD");
  await git(cwd, "add", "-A");
  if (await git(cwd, "status", "--porcelain"))
    await git(
      cwd,
      "-c",
      "user.name=AbraCode",
      "-c",
      "user.email=worker@localhost",
      "commit",
      "-m",
      "Implement approved change",
    );
  const head = checkedCommit(await git(cwd, "rev-parse", "HEAD"));
  if (head === base) throw Error("The worker returned the unchanged base");
  return temporaryGit(async (root) => {
    const file = join(root, "candidate.bundle");
    await git(cwd, "bundle", "create", file, "HEAD", "^" + base);
    return { base: Commit.make(base), head: Commit.make(head), data: await readBundle(file) };
  });
}
