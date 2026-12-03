import { execFile } from "node:child_process";
import { createPrivateKey, randomUUID, X509Certificate } from "node:crypto";
import { lstat, mkdir, open, readFile, realpath, rename, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { Schema } from "effect";

export class CredentialError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export async function privateDirectory(requested: string, create = false) {
  const path = resolve(requested);
  let ancestor = path;
  while (true) {
    try {
      if ((await realpath(ancestor)) !== ancestor) throw Error("Private directory is redirected");
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      ancestor = dirname(ancestor);
    }
  }
  if (create) await mkdir(path, { recursive: true, mode: 0o700 });
  try {
    const info = await lstat(path);
    if (!info.isDirectory() || info.isSymbolicLink() || info.mode & 0o077)
      throw Error("Directory must be private and not redirected");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

/** Native errors can quote submitted keys. Keep only a bounded classification. */
export function privateCommand(
  argv: readonly string[],
  input?: Buffer | string,
  timeout = 15000,
  maxBuffer = 8 * 1024 * 1024,
  signal?: AbortSignal,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      argv[0],
      argv.slice(1),
      { encoding: "buffer", timeout, maxBuffer, signal },
      (error, stdout) =>
        error ? reject(new CredentialError("issuer_unavailable")) : resolve(stdout),
    );
    child.stdin!.on("error", () => {});
    child.stdin!.end(input);
  });
}

export async function atomicPrivate(path: string, value: string | Buffer) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = path + "." + randomUUID();
  try {
    const file = await open(temporary, "wx", 0o600);
    try {
      await file.writeFile(value);
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temporary, path);
    const directory = await open(dirname(path), "r");
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
  } finally {
    await rm(temporary, { force: true });
  }
}
export const privateJson = (path: string, value: unknown) =>
  atomicPrivate(path, JSON.stringify(value) + "\n");

export async function readPrivateJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw new CredentialError("invalid_candidate");
  }
}

export const CredentialEnrollment = Schema.Struct({
  schema_version: Schema.Literal(1),
  cluster_uid: Schema.String,
  principal: Schema.String,
  principal_uid: Schema.String,
  route_pod: Schema.String,
  kube_audience: Schema.String,
  router_identity: Schema.String,
});
export type CredentialEnrollment = typeof CredentialEnrollment.Type;
const Lifetime = Schema.Struct({ issued_at: Schema.Finite, expires_at: Schema.Finite });
export const CredentialMetadata = Schema.Struct({
  schema_version: Schema.Literal(1),
  generation: Schema.String,
  cluster_uid: Schema.String,
  expires_at: Schema.Finite,
  renew_after: Schema.Finite,
});
export type CredentialMetadata = typeof CredentialMetadata.Type;
export const CredentialHealth = Schema.Struct({
  schema_version: Schema.Literal(1),
  state: Schema.Literals([
    "healthy",
    "degraded",
    "waiting",
    "identity_conflict",
    "enrollment_required",
    "enrollment_revoked",
  ]),
  reason: Schema.optional(Schema.String),
  generation: Schema.optional(Schema.NullOr(Schema.String)),
  expires_at: Schema.optional(Schema.NullOr(Schema.Finite)),
  renew_after: Schema.optional(Schema.Finite),
  retry_at: Schema.optional(Schema.Finite),
  checked_at: Schema.optional(Schema.Finite),
  failures: Schema.optional(Schema.Int),
  cluster_uid: Schema.optional(Schema.String),
});
export type CredentialHealth = typeof CredentialHealth.Type;
export type Candidate = Record<
  "kube.token" | "api.token" | "client.pem" | "ca.pem" | "connection.json",
  Buffer
>;
const Claims = Schema.Struct({
  sub: Schema.String,
  iss: Schema.NonEmptyString,
  exp: Schema.Int,
  iat: Schema.Int,
  aud: Schema.Union([Schema.String, Schema.Array(Schema.String)]),
});

export function tokenClaims(value: Buffer) {
  try {
    return Schema.decodeUnknownSync(Claims)(
      JSON.parse(Buffer.from(value.toString().trim().split(".")[1], "base64url").toString()),
    );
  } catch {
    throw new CredentialError("invalid_candidate");
  }
}

function tokenLifetime(value: Buffer, principal: string, audience: string, now: number) {
  const claims = tokenClaims(value);
  const audiences = typeof claims.aud === "string" ? [claims.aud] : claims.aud;
  if (
    claims.sub !== principal ||
    claims.exp <= now + 10 ||
    claims.iat > now + 30 ||
    claims.exp <= claims.iat ||
    !audiences.includes(audience)
  )
    throw new CredentialError("invalid_candidate");
  return {
    issued_at: claims.iat,
    expires_at: claims.exp,
    audiences,
    principal,
    issuer: claims.iss,
  };
}

function certificate(value: Buffer, now: number, uri?: string, privateKey = false) {
  try {
    const cert = new X509Certificate(value);
    const lifetime = Schema.decodeSync(Lifetime)({
      issued_at: Date.parse(cert.validFrom) / 1000,
      expires_at: Date.parse(cert.validTo) / 1000,
    });
    if (lifetime.issued_at > now + 30 || lifetime.expires_at <= now + 10)
      throw new CredentialError("invalid_candidate");
    if (privateKey && !cert.checkPrivateKey(createPrivateKey(value)))
      throw new CredentialError("invalid_candidate");
    if (uri && (cert.subjectAltName?.match(/URI:[^,\s]+/g) ?? []).join() !== "URI:" + uri)
      throw new CredentialError("identity_conflict");
    return { cert, lifetime };
  } catch (error) {
    if (error instanceof CredentialError) throw error;
    throw new CredentialError("invalid_candidate");
  }
}

const Connection = Schema.Struct({
  clusters: Schema.Array(
    Schema.Struct({
      cluster: Schema.Struct({
        server: Schema.String,
        "certificate-authority-data": Schema.NonEmptyString,
      }),
    }),
  ).check(Schema.isMinLength(1)),
});

export function candidateConnection(candidate: Candidate) {
  try {
    const value = Schema.decodeUnknownSync(Connection)(
      JSON.parse(candidate["connection.json"].toString()),
    ).clusters[0].cluster;
    if (new URL(value.server).protocol !== "https:") throw Error();
    return value;
  } catch {
    throw new CredentialError("invalid_candidate");
  }
}

export function validateCandidate(
  candidate: Candidate,
  enrollment: CredentialEnrollment,
  now: number,
) {
  const tokens = {
    "kube.token": tokenLifetime(
      candidate["kube.token"],
      enrollment.principal,
      enrollment.kube_audience,
      now,
    ),
    "api.token": tokenLifetime(
      candidate["api.token"],
      enrollment.principal,
      "api.ate-system.svc",
      now,
    ),
  };
  const cert = certificate(candidate["client.pem"], now, enrollment.router_identity, true).lifetime;
  // Retire expired overlap roots; never publish trust containing no current CA.
  const roots =
    candidate["ca.pem"]
      .toString()
      .match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) ?? [];
  const current: string[] = [];
  for (const root of roots) {
    if (!new X509Certificate(root).ca) throw new CredentialError("invalid_candidate");
    try {
      certificate(Buffer.from(root), now);
      current.push(root);
    } catch {
      /* retired overlap */
    }
  }
  if (!current.length) throw new CredentialError("invalid_candidate");
  candidate["ca.pem"] = Buffer.from(current.join("\n") + "\n");
  candidateConnection(candidate);
  const material = [...Object.values(tokens), cert];
  return {
    schema_version: 1 as const,
    generation: randomUUID(),
    tokens,
    certificate: cert,
    expires_at: Math.min(...material.map((v) => v.expires_at)),
    renew_after: Math.min(
      ...material.map((v) => v.expires_at - Math.min(1800, (v.expires_at - v.issued_at) / 5)),
    ),
    cluster_uid: enrollment.cluster_uid,
  };
}

/** Each replacement is valid for one principal. Publish metadata last for crash recovery. */
export async function publishCredentials(
  state: string,
  candidate: Candidate,
  metadata: CredentialMetadata,
) {
  for (const name of ["kube.token", "api.token", "client.pem", "ca.pem"] as const)
    await atomicPrivate(join(state, "client", name), candidate[name]);
  const raw = candidateConnection(candidate);
  await privateJson(join(state, "client/kubeconfig"), {
    apiVersion: "v1",
    kind: "Config",
    "current-context": "abra",
    clusters: [
      {
        name: "abra",
        cluster: {
          server: raw.server,
          "certificate-authority-data": raw["certificate-authority-data"],
        },
      },
    ],
    contexts: [
      { name: "abra", context: { cluster: "abra", namespace: "abra-client", user: "controller" } },
    ],
    users: [{ name: "controller", user: { tokenFile: join(state, "client/kube.token") } }],
  });
  await privateJson(join(state, "client/metadata.json"), metadata);
}
