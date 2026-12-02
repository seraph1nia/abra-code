import { randomUUID, randomBytes } from "node:crypto";
import { chmod, lstat, mkdir, readFile, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { Schema } from "effect";
import { axRelease } from "../../sandbox/ax-contract.ts";
import { axDeclarationContent } from "../../sandbox/ax-observations.ts";
import { sha256Json } from "../../digest.ts";
import {
  atomicPrivate,
  privateCommand,
  privateDirectory,
  privateJson,
  readPrivateJson,
} from "../../sandbox/credential-material.ts";
import { nativeObject, type NativeObject } from "./operator-native.ts";

export const modelNamespace = "abra-model";
export const modelHost = "litellm.abra-model.svc.cluster.local";
export const GatewayPrivate = Schema.Struct({
  model: Schema.String.check(Schema.isPattern(/^chatgpt\//)),
  master_key: Schema.String,
  db_password: Schema.String,
  database_url: Schema.String,
});
export async function initializeGateway(state: string, model?: string) {
  const path = join(state, "private.json");
  const old = await readPrivateJson(path);
  if (old !== undefined) {
    const value = Schema.decodeUnknownSync(GatewayPrivate)(old);
    if (model && model !== value.model) throw Error("Existing private state selects another model");
    return value;
  }
  if (!model?.startsWith("chatgpt/")) throw Error("Select an explicit ChatGPT subscription model");
  const password = randomBytes(32).toString("hex");
  const value = {
    model,
    master_key: "sk-" + randomBytes(32).toString("hex"),
    db_password: password,
    database_url: `postgresql://litellm:${password}@litellm-db:5432/litellm`,
  };
  await privateJson(path, value);
  return value;
}
export async function gatewayTls(state: string) {
  const target = join(state, "tls");
  await privateDirectory(target);
  const present = await lstat(target).then(
    () => true,
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return false;
      throw error;
    },
  );
  if (present) {
    await Promise.all(
      ["ca.pem", "server.crt", "server.key"].map((name) => readFile(join(target, name))),
    );
    return;
  }
  const temporary = join(state, ".tls-" + randomUUID());
  await mkdir(temporary, { mode: 0o700 });
  try {
    await privateCommand([
      "openssl",
      "req",
      "-x509",
      "-newkey",
      "rsa:3072",
      "-nodes",
      "-sha256",
      "-days",
      "3650",
      "-keyout",
      join(temporary, "ca.key"),
      "-out",
      join(temporary, "ca.pem"),
      "-subj",
      "/CN=Abra AX model origin",
      "-addext",
      "basicConstraints=critical,CA:TRUE",
      "-addext",
      "keyUsage=critical,keyCertSign,cRLSign",
    ]);
    await privateCommand([
      "openssl",
      "req",
      "-new",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      join(temporary, "server.key"),
      "-out",
      join(temporary, "server.csr"),
      "-subj",
      "/CN=" + modelHost,
    ]);
    await atomicPrivate(
      join(temporary, "extensions"),
      `subjectAltName=DNS:${modelHost},IP:127.0.0.1\nbasicConstraints=critical,CA:FALSE\nextendedKeyUsage=serverAuth\nkeyUsage=critical,digitalSignature,keyEncipherment\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid,issuer\n`,
    );
    await privateCommand([
      "openssl",
      "x509",
      "-req",
      "-sha256",
      "-days",
      "825",
      "-in",
      join(temporary, "server.csr"),
      "-CA",
      join(temporary, "ca.pem"),
      "-CAkey",
      join(temporary, "ca.key"),
      "-CAcreateserial",
      "-extfile",
      join(temporary, "extensions"),
      "-out",
      join(temporary, "server.crt"),
    ]);
    for (const name of ["ca.key", "server.csr", "extensions", "ca.srl"])
      await rm(join(temporary, name), { force: true });
    for (const name of await readdir(temporary)) await chmod(join(temporary, name), 0o600);
    await rename(temporary, target);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

export async function gatewayDefinitions(state: string, owner: string) {
  const privateValue = await initializeGateway(state);
  await gatewayTls(state);
  let template = await readFile(
    new URL("../../../../../scripts/sandbox/ax/gateway.json", import.meta.url),
    "utf8",
  );
  const values = {
    OWNER: owner,
    LITELLM_IMAGE: axRelease.litellm_image,
    POSTGRES_USER: "litellm",
    POSTGRES_DB: "litellm",
    POSTGRES_PASSWORD: privateValue.db_password,
    DATABASE_URL: privateValue.database_url,
    LITELLM_MASTER_KEY: privateValue.master_key,
    ABRA_CHATGPT_MODEL: privateValue.model,
    TLS_CERT: (await readFile(join(state, "tls/server.crt"))).toString("base64"),
    TLS_KEY: (await readFile(join(state, "tls/server.key"))).toString("base64"),
  };
  for (const [key, value] of Object.entries(values))
    template = template.replaceAll(JSON.stringify("@@" + key + "@@"), JSON.stringify(value));
  const documents: unknown[] = JSON.parse(template);
  return documents.map(nativeObject);
}

/** Full operative comparison, with only explicit Kubernetes/operational allowances. */
export function gatewayContent(value: NativeObject) {
  const content = axDeclarationContent(value);
  const spec = content.spec as Record<string, unknown> | undefined;
  if (spec && value.kind === "Deployment") {
    if (spec.replicas !== 0 && spec.replicas !== 1)
      throw Error("Gateway must have at most one token writer");
    content.spec = { ...spec, replicas: 0 };
  }
  if (spec && value.kind === "Service") {
    const { clusterIP: _ip, clusterIPs: _ips, ...operative } = spec;
    content.spec = operative;
  }
  if (spec && value.kind === "PersistentVolumeClaim") {
    const { volumeName: _volume, ...operative } = spec;
    content.spec = operative;
  }
  if (spec && value.kind === "Pod") {
    const { nodeName: _node, ...operative } = spec;
    content.spec = operative;
  }
  if (spec && value.kind === "StatefulSet") {
    const copy = structuredClone(spec) as {
      template?: { metadata?: { annotations?: Record<string, string> } };
    };
    const annotations = copy.template?.metadata?.annotations;
    if (annotations) {
      delete annotations["kubectl.kubernetes.io/restartedAt"];
      if (!Object.keys(annotations).length) delete copy.template!.metadata!.annotations;
    }
    content.spec = copy;
  }
  return sha256Json(content);
}
