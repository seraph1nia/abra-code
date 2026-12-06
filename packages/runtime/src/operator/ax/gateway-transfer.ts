import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Schema } from "effect";
import { sha256 } from "../../digest.ts";
import { axRelease } from "../../sandbox/ax-contract.ts";
import {
  atomicPrivate,
  privateCommand,
  privateDirectory,
  privateJson,
  readPrivateJson,
} from "../../sandbox/credential-material.ts";
import { modelNamespace } from "./gateway-definition.ts";
import { publishGatewayTrust } from "./gateway-trust.ts";
import type { ModelGateway } from "./model-gateway.ts";

const Backup = Schema.Struct({
  version: Schema.Literal(1),
  owner: Schema.String,
  image: Schema.String,
  files: Schema.Record(Schema.String, Schema.String),
  source_installation_uid: Schema.String,
});
const required = [
  "login.tar",
  "database.dump",
  "private.json",
  "scoped.key",
  "tls/ca.pem",
  "tls/server.crt",
  "tls/server.key",
];

async function exists(path: string) {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}
async function tree(root: string, prefix = ""): Promise<string[]> {
  const result: string[] = [];
  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const name = join(prefix, entry.name);
    if (entry.isDirectory()) result.push(...(await tree(root, name)));
    else if (entry.isFile()) result.push(name);
    else throw Error("Private backup contains an unsupported file type");
  }
  return result;
}
function safeName(name: string) {
  return (
    /^[a-zA-Z0-9._/-]{1,256}$/.test(name) &&
    !name.startsWith("/") &&
    !name.split("/").includes("..")
  );
}
export async function validateLoginArchive(path: string) {
  const names = (await privateCommand(["tar", "-Ptf", path, "--quoting-style=escape"]))
    .toString()
    .trim()
    .split("\n");
  const entries = (await privateCommand(["tar", "-Ptvf", path, "--quoting-style=escape"]))
    .toString()
    .trim()
    .split("\n");
  if (!names.length || !names.every(safeName) || entries.some((line) => !/^[d-]/.test(line)))
    throw Error("Login backup contains unsupported paths or links");
}
export async function restoreGatewayFiles(gateway: ModelGateway) {
  const archive = join(gateway.state, "login.tar");
  await validateLoginArchive(archive);
  await gateway.quiesce();
  await gateway.statePod();
  await gateway.native.k(
    ["-n", modelNamespace, "exec", "-i", "litellm-state", "--", "tar", "-C", "/login", "-xf", "-"],
    await readFile(archive),
    60000,
  );
  await gateway.native.k([
    "-n",
    modelNamespace,
    "exec",
    "litellm-state",
    "--",
    "sh",
    "-ec",
    "test -s /login/auth.json",
  ]);
  if (await exists(join(gateway.state, "database.dump")))
    await gateway.native.k(
      [
        "-n",
        modelNamespace,
        "exec",
        "-i",
        "litellm-db-0",
        "--",
        "pg_restore",
        "-U",
        "litellm",
        "-d",
        "litellm",
        "--clean",
        "--if-exists",
        "--no-owner",
      ],
      await readFile(join(gateway.state, "database.dump")),
      120000,
    );
  await gateway.stopStatePod();
}
export async function exportGateway(gateway: ModelGateway, requested: string) {
  await gateway.preflight();
  const target = resolve(requested);
  if (await exists(target)) throw Error("Select a new private backup directory");
  const source = await gateway.native.get("Namespace", "ax-system");
  if (!source?.metadata.uid) throw Error("Gateway installation identity unavailable");
  await privateDirectory(target, true);
  await gateway.quiesce();
  await gateway.statePod();
  // Preserve the existing dump contract without imposing the credential response-size bound.
  await atomicPrivate(
    join(target, "login.tar"),
    await gateway.native.k(
      ["-n", modelNamespace, "exec", "litellm-state", "--", "tar", "-C", "/login", "-cf", "-", "."],
      undefined,
      60000,
      Infinity,
    ),
  );
  await atomicPrivate(
    join(target, "database.dump"),
    await gateway.native.k(
      [
        "-n",
        modelNamespace,
        "exec",
        "litellm-db-0",
        "--",
        "pg_dump",
        "-U",
        "litellm",
        "-d",
        "litellm",
        "-Fc",
        "--no-owner",
      ],
      undefined,
      120000,
      Infinity,
    ),
  );
  for (const name of ["private.json", "scoped.key"])
    if (await exists(join(gateway.state, name)))
      await atomicPrivate(join(target, name), await readFile(join(gateway.state, name)));
  for (const name of await tree(join(gateway.state, "tls")))
    await atomicPrivate(
      join(target, "tls", name),
      await readFile(join(gateway.state, "tls", name)),
    );
  const files: Record<string, string> = {};
  for (const name of await tree(target)) files[name] = sha256(await readFile(join(target, name)));
  if ((await gateway.native.get("Namespace", "ax-system"))?.metadata.uid !== source.metadata.uid)
    throw Error("Gateway installation changed during export; preserve the incomplete backup");
  await privateJson(join(target, "backup.json"), {
    version: 1,
    owner: gateway.owner,
    image: axRelease.litellm_image,
    files,
    source_installation_uid: source.metadata.uid,
  });
  await gateway.stopStatePod();
  return { backup: target, proxy: "quiesced", current_state_exported: true };
}

export async function restoreGateway(gateway: ModelGateway, requested: string, recover: boolean) {
  const backupRoot = resolve(requested);
  await privateDirectory(backupRoot);
  const backup = Schema.decodeUnknownSync(Backup)(
    await readPrivateJson(join(backupRoot, "backup.json")),
  );
  if (
    backup.owner !== gateway.owner ||
    backup.image !== axRelease.litellm_image ||
    required.some((name) => !(name in backup.files))
  )
    throw Error("Current login, keys, database and TLS backup are required");
  for (const [name, hash] of Object.entries(backup.files)) {
    if (
      !safeName(name) ||
      (await realpath(join(backupRoot, name))) !== join(backupRoot, name) ||
      !(await lstat(join(backupRoot, name))).isFile() ||
      sha256(await readFile(join(backupRoot, name))) !== hash
    )
      throw Error("Private gateway backup is incomplete or changed");
  }
  await validateLoginArchive(join(backupRoot, "login.tar"));
  const existing = await gateway.own("Deployment", "litellm", modelNamespace);
  if (!recover && ((await exists(join(gateway.state, "private.json"))) || existing))
    throw Error(
      "Restore requires fresh target state and no existing gateway; preserve current refreshed login",
    );
  if (recover) {
    await gateway.preflight();
    const spec = Schema.decodeUnknownSync(Schema.Struct({ replicas: Schema.Int }))(existing?.spec);
    if (spec.replicas !== 0)
      throw Error("Recover requires the owned gateway to be explicitly quiesced");
    for (const name of required.filter((n) => !["login.tar", "database.dump"].includes(n)))
      if (
        !(await readFile(join(gateway.state, name))).equals(await readFile(join(backupRoot, name)))
      )
        throw Error("Recovery credentials or TLS differ from the quiesced gateway");
  }
  for (const name of Object.keys(backup.files))
    await atomicPrivate(join(gateway.state, name), await readFile(join(backupRoot, name)));
  await gateway.prepare();
  await restoreGatewayFiles(gateway);
  await publishGatewayTrust(gateway);
  await gateway.start();
  await gateway.key();
  return { restored: true, qualification: "required for the new installation" };
}
