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
export async function readBundle(file: string) {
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
