import { access, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Effect, Schema } from "effect";
import { AbsolutePath, LockKey } from "@abracode/contracts/identities";
import { FileLocks } from "../storage/lock.ts";
import {
  CredentialEnrollment,
  CredentialError,
  CredentialHealth,
  CredentialMetadata,
  privateCommand,
  privateJson,
  readPrivateJson,
  publishCredentials,
  validateCandidate,
  type Candidate,
} from "./credential-material.ts";

export interface CredentialIssuer {
  verify(enrollment: CredentialEnrollment): Promise<void>;
  issue(enrollment: CredentialEnrollment): Promise<Candidate>;
}

/** Routine identity only: no administrator kubeconfig, Secret access or model credentials. */
export class NativeCredentialIssuer implements CredentialIssuer {
  constructor(private readonly state: string) {}
  private kube(...args: string[]) {
    return privateCommand([
      "kubectl",
      "--kubeconfig",
      join(this.state, "client/kubeconfig"),
      "--request-timeout=5s",
      ...args,
    ]);
  }
  async verify(e: CredentialEnrollment) {
    const who = JSON.parse((await this.kube("auth", "whoami", "-o", "json")).toString()).status
      .userInfo;
    if (who.username !== e.principal || who.uid !== e.principal_uid)
      throw new CredentialError("identity_conflict");
    const installation = (
      await this.kube("get", "namespace", "ax-system", "-o", "jsonpath={.metadata.uid}")
    ).toString();
    if (installation !== e.cluster_uid) throw new CredentialError("identity_conflict");
  }
  async issue(e: CredentialEnrollment): Promise<Candidate> {
    await this.verify(e);
    const kube = await this.kube(
      "-n",
      "abra-client",
      "create",
      "token",
      "controller",
      "--duration=8h",
      "--audience=" + e.kube_audience,
    );
    const api = await this.kube(
      "-n",
      "abra-client",
      "create",
      "token",
      "controller",
      "--duration=8h",
      "--audience=api.ate-system.svc",
    );
    const cert = await this.kube(
      "-n",
      "abra-client",
      "exec",
      e.route_pod,
      "--",
      "cat",
      "/identity/client.pem",
    );
    const ca = await this.kube(
      "-n",
      "abra-client",
      "exec",
      e.route_pod,
      "--",
      "cat",
      "/identity/ca.pem",
    );
    const raw = JSON.parse(
      (await this.kube("config", "view", "--minify", "--raw", "-o", "json")).toString(),
    );
    await this.verify(e);
    return {
      "kube.token": kube,
      "api.token": api,
      "client.pem": cert,
      "ca.pem": ca,
      "connection.json": Buffer.from(JSON.stringify({ clusters: raw.clusters })),
    };
  }
}

export class CredentialManager {
  constructor(
    readonly state: string,
    private readonly issuer: CredentialIssuer = new NativeCredentialIssuer(state),
    private readonly clock: () => number = () => Date.now() / 1000,
  ) {}
  async status(): Promise<CredentialHealth> {
    const raw = await readPrivateJson(join(this.state, "client/credential-health.json"));
    const value =
      raw === undefined
        ? {
            schema_version: 1 as const,
            state: "enrollment_required" as const,
            reason: "enrollment_required",
          }
        : Schema.decodeUnknownSync(CredentialHealth)(raw);
    if (["healthy", "degraded"].includes(value.state) && (value.expires_at ?? 0) <= this.clock())
      return { ...value, state: "waiting", reason: "credential_expired" };
    return value;
  }
  async ensure(force = false): Promise<CredentialHealth> {
    const client = join(this.state, "client");
    await mkdir(client, { recursive: true, mode: 0o700 });
    const locks = new FileLocks(AbsolutePath.make(client));
    return Effect.runPromise(
      locks.with(
        LockKey.make("credentials"),
        () =>
          Effect.tryPromise({
            try: () => this.renew(force),
            catch: () => new CredentialError("invalid_state"),
          }),
        { waitSeconds: 30 },
      ),
    );
  }
  private async retain(value: CredentialHealth) {
    await privateJson(join(this.state, "client/credential-health.json"), value);
    return value;
  }
  private terminal(
    state: "enrollment_required" | "enrollment_revoked" | "identity_conflict",
    now: number,
  ) {
    return this.retain({ schema_version: 1, state, reason: state, checked_at: now });
  }
  private healthy(metadata: CredentialMetadata, now: number) {
    return this.retain({
      schema_version: 1,
      state: "healthy",
      generation: metadata.generation,
      expires_at: metadata.expires_at,
      renew_after: metadata.renew_after,
      checked_at: now,
      cluster_uid: metadata.cluster_uid,
    });
  }
  private async renew(force: boolean): Promise<CredentialHealth> {
    const now = this.clock();
    const enrolled = await readPrivateJson(join(this.state, "client/credential-enrollment.json"));
    const raw = await readPrivateJson(join(this.state, "client/metadata.json"));
    if (!enrolled) return this.terminal(raw ? "enrollment_revoked" : "enrollment_required", now);
    const enrollment = Schema.decodeUnknownSync(CredentialEnrollment)(enrolled);
    let metadata: CredentialMetadata | undefined;
    try {
      metadata = Schema.decodeUnknownSync(CredentialMetadata)(raw);
      for (const leaf of ["kube.token", "api.token", "client.pem", "ca.pem", "kubeconfig"])
        await access(join(this.state, "client", leaf));
    } catch {
      metadata = undefined;
    }
    const previous = await this.status();
    if (!force && ["identity_conflict", "enrollment_revoked"].includes(previous.state))
      return previous;
    if (metadata && metadata.cluster_uid !== enrollment.cluster_uid)
      return this.terminal("identity_conflict", now);
    if (!force && (previous.retry_at ?? 0) > now)
      return metadata && metadata.expires_at > now ? previous : { ...previous, state: "waiting" };
    try {
      if (!force && metadata && metadata.renew_after > now && previous.state !== "degraded") {
        await this.issuer.verify(enrollment);
        return this.healthy(metadata, now);
      }
      const candidate = await this.issuer.issue(enrollment);
      const next = validateCandidate(candidate, enrollment, now);
      await publishCredentials(this.state, candidate, next);
      return this.healthy(next, now);
    } catch (error) {
      const reason = error instanceof CredentialError ? error.code : "invalid_candidate";
      const failures = Math.min((previous.failures ?? 0) + 1, 8);
      return this.retain({
        schema_version: 1,
        state:
          reason === "identity_conflict" || reason === "enrollment_revoked"
            ? reason
            : metadata && metadata.expires_at > now
              ? "degraded"
              : "waiting",
        reason,
        failures,
        retry_at: Math.floor(now + Math.min(300, 5 * 2 ** failures)),
        checked_at: Math.floor(now),
        expires_at: metadata?.expires_at ?? null,
        generation: metadata?.generation ?? null,
      });
    }
  }
}
