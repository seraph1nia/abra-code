import { Commit } from "@abracode/contracts/identities";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, writeFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const run = promisify(execFile);
const maxBytes = 64 * 1024 * 1024;
export async function git(cwd: string, ...args: string[]) {
  return (
    await run(
      "git",
      ["-c", "core.hooksPath=/dev/null", "-c", "protocol.file.allow=always", ...args],
      { cwd, timeout: 90000, maxBuffer: 8 * 1024 * 1024 },
    )
  ).stdout.trimEnd();
}
export async function temporaryGit<A>(use: (root: string) => Promise<A>) {
  const root = await mkdtemp(join(tmpdir(), "abra-bundle-"));
  try {
    return await use(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
export const checkedCommit = (oid: string) => {
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(oid)) throw Error("Expected a complete commit ID");
  return oid;
};
async function readBundle(file: string) {
  if ((await stat(file)).size > maxBytes) throw Error("Git bundle exceeds the transfer limit");
  return (await readFile(file)).toString("base64");
}
export async function storeBundle(root: string, data: string) {
  if (!data.length || data.length > 4 * Math.ceil(maxBytes / 3))
    throw Error("Invalid Git bundle size");
  const bytes = Buffer.from(data, "base64");
  if (bytes.toString("base64") !== data) throw Error("Invalid Git bundle encoding");
  const path = join(root, "transfer.bundle");
  await writeFile(path, bytes, { flag: "wx", mode: 0o600 });
  return path;
}
/** Export only objects reachable from the assigned revision. Never copy .git/config or the worktree. */
export async function sourceBundle(cwd: string, base: string) {
  return temporaryGit(async (root) => {
    await git(root, "init", "--bare", "-q");
    await git(root, "fetch", "--no-tags", cwd, checkedCommit(base) + ":refs/heads/approved");
    const file = join(root, "source.bundle");
    await git(root, "bundle", "create", file, "refs/heads/approved");
    return readBundle(file);
  });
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
