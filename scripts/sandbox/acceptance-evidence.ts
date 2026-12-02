import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, readFile, readdir, readlink } from "node:fs/promises";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { privateCommand, privateJson } from "@abracode/runtime/ax-operator";

export const acceptanceRepo = fileURLToPath(new URL("../../", import.meta.url));
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
/** Hash existing backups without copying credential bytes into retained evidence. */
export async function backupManifest(root: string, prefix = ""): Promise<Record<string, string>> {
  if (!(await exists(root))) return {};
  const result: Record<string, string> = {};
  for (const entry of (await readdir(join(root, prefix), { withFileTypes: true })).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const name = join(prefix, entry.name);
    if (entry.isDirectory()) Object.assign(result, await backupManifest(root, name));
    else if (entry.isFile()) result[name] = hash(await readFile(join(root, name)));
    else throw Error("Existing backup contains a redirected or unsupported entry");
  }
  return result;
}
export async function assertGatewayIdentity(before: string, after: string) {
  for (const leaf of [
    "private.json",
    "scoped.key",
    "tls/ca.pem",
    "tls/server.crt",
    "tls/server.key",
  ])
    if (!(await readFile(join(before, leaf))).equals(await readFile(join(after, leaf))))
      throw Error(
        "Transferred gateway credential/TLS identity changed; preserve current recovery state",
      );
}
export async function sourceManifest() {
  const { stdout } = await promisify(execFile)(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: acceptanceRepo, maxBuffer: 8 * 1024 * 1024 },
  );
  const result: Record<string, string> = {};
  for (const name of [...new Set(stdout.split("\0"))].sort()) {
    if (
      !name ||
      !(
        ["packages", "apps", "scripts"].includes(name.split("/")[0]) ||
        (!name.includes("/") && /\.(json|yaml|ts|mts)$/.test(name))
      )
    )
      continue;
    const path = join(acceptanceRepo, name);
    try {
      const info = await lstat(path);
      result[name] = hash(
        info.isSymbolicLink()
          ? "link:" + (await readlink(path))
          : info.isFile()
            ? await readFile(path)
            : "absent",
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      result[name] = hash("absent");
    }
  }
  return result;
}
async function exists(path: string) {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}
function fields(value: unknown, names: string[]) {
  if (!value || typeof value !== "object") return [];
  return names.flatMap((name) => {
    const item = (value as Record<string, unknown>)[name];
    return typeof item === "string" ? [item] : [];
  });
}
async function textFiles(root: string): Promise<string[]> {
  const result: string[] = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) result.push(...(await textFiles(path)));
    else if (entry.isFile() && /\.(json|log|txt)$/.test(entry.name)) result.push(path);
  }
  return result;
}
/** Fail without printing/persisting any matched value, including its base64 form. */
export async function assertSanitizedEvidence(evidence: string, state: string) {
  const secrets: string[] = [];
  if (await exists(join(state, "private.json")))
    secrets.push(
      ...fields(JSON.parse(await readFile(join(state, "private.json"), "utf8")), [
        "master_key",
        "db_password",
        "database_url",
      ]),
    );
  if (await exists(join(state, "scoped.key")))
    secrets.push((await readFile(join(state, "scoped.key"), "utf8")).trim());
  const archive = join(state, "login.tar");
  if (await exists(archive)) {
    const names = (await privateCommand(["tar", "-tf", archive])).toString().split("\n");
    const auth = names.find((name) => /^(?:\.\/)*auth\.json$/.test(name));
    if (!auth) throw Error("Current login archive cannot be checked for private evidence");
    const value = JSON.parse(
      (await privateCommand(["tar", "-xOf", archive, "--", auth])).toString(),
    );
    secrets.push(...fields(value, ["access_token", "refresh_token", "id_token"]));
  }
  if (await exists(join(state, "client/provider.json"))) {
    const value = JSON.parse(await readFile(join(state, "client/provider.json"), "utf8"));
    for (const provider of Object.values(value.providers ?? {})) {
      if (provider && typeof provider === "object" && "settings" in provider)
        secrets.push(...fields(provider.settings, ["apiKey"]));
    }
  }
  for (const leaf of ["kube.token", "api.token", "client.pem"]) {
    const path = join(state, "client", leaf);
    if (!(await exists(path))) continue;
    const value = await readFile(path, "utf8");
    if (leaf.endsWith(".token")) secrets.push(value.trim());
    else
      secrets.push(
        ...(value.match(
          /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
        ) ?? []),
      );
  }
  const values = secrets.filter((value) => value.length >= 8 && value !== "ax-placeholder");
  values.push(...values.map((value) => JSON.stringify(value).slice(1, -1)));
  values.push(...values.map((value) => Buffer.from(value).toString("base64")));
  const files = await textFiles(evidence),
    findings: string[] = [];
  for (const path of files) {
    const content = await readFile(path, "utf8");
    if (values.some((value) => content.includes(value))) findings.push(relative(evidence, path));
  }
  await privateJson(join(evidence, "secret-scan.json"), {
    text_files_checked: files.length,
    findings,
  });
  if (findings.length)
    throw Error(
      "Private credentials appeared in retained evidence; inspect the finding paths before exporting",
    );
}
