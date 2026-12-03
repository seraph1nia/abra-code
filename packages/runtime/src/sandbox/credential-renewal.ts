import { access, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Duration, Effect, Schema } from "effect";
import { credentialRenewalDuration } from "../observability.ts";
import { AbsolutePath, LockKey } from "@abracode/contracts/identities";
import { FileLocks } from "../storage/lock.ts";
import { NativeWhoami } from "./native-observation.ts";
import { IssuerCleanupUncertain } from "./private-command.ts";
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
  verify(enrollment: CredentialEnrollment, signal?: AbortSignal): Promise<void>;
  issue(enrollment: CredentialEnrollment, signal?: AbortSignal): Promise<Candidate>;
}

/** Routine identity only: no administrator kubeconfig, Secret access or model credentials. */
export class NativeCredentialIssuer implements CredentialIssuer {
  constructor(private readonly state: string) {}
  private kube(signal: AbortSignal | undefined, ...args: string[]) {
    return privateCommand(
      [
        "kubectl",
        "--kubeconfig",
        join(this.state, "client/kubeconfig"),
        "--request-timeout=5s",
        ...args,
      ],
      undefined,
      15000,
      8 * 1024 * 1024,
      signal,
    );
  }
  async verify(e: CredentialEnrollment, signal?: AbortSignal) {
    const who = Schema.decodeSync(Schema.fromJsonString(NativeWhoami))(
      (await this.kube(signal, "auth", "whoami", "-o", "json")).toString(),
    ).status.userInfo;
    if (who.username !== e.principal || who.uid !== e.principal_uid)
      throw new CredentialError("identity_conflict");
    const installation = (
      await this.kube(signal, "get", "namespace", "ax-system", "-o", "jsonpath={.metadata.uid}")
    ).toString();
    if (installation !== e.cluster_uid) throw new CredentialError("identity_conflict");
  }
  async issue(e: CredentialEnrollment, signal?: AbortSignal): Promise<Candidate> {
    await this.verify(e, signal);
    const kube = await this.kube(
      signal,
      "-n",
      "abra-client",
      "create",
      "token",
      "controller",
      "--duration=8h",
      "--audience=" + e.kube_audience,
    );
    const api = await this.kube(
      signal,
      "-n",
      "abra-client",
      "create",
      "token",
      "controller",
      "--duration=8h",
      "--audience=api.ate-system.svc",
    );
    const cert = await this.kube(
      signal,
      "-n",
      "abra-client",
      "exec",
      e.route_pod,
      "--",
      "cat",
      "/identity/client.pem",
    );
    const ca = await this.kube(
      signal,
      "-n",
      "abra-client",
      "exec",
      e.route_pod,
      "--",
      "cat",
      "/identity/ca.pem",
    );
    const raw = JSON.parse(
      (await this.kube(signal, "config", "view", "--minify", "--raw", "-o", "json")).toString(),
    );
    await this.verify(e, signal);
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
  readonly metrics = { attempted: 0, renewed: 0, failed: 0, canceled: 0 };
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
  async ensure(force = false, signal?: AbortSignal): Promise<CredentialHealth> {
    const client = join(this.state, "client");
    await mkdir(client, { recursive: true, mode: 0o700 });
    const locks = new FileLocks(AbsolutePath.make(client));
    return Effect.runPromise(
      locks
        .with(
          LockKey.make("credentials"),
          () =>
            Effect.tryPromise({
              try: () => this.renew(force, signal),
              catch: () => new CredentialError("invalid_state"),
            }).pipe(Effect.uninterruptible),
          { waitSeconds: 30 },
        )
        .pipe(
          Effect.withSpan("Credentials.ensure"),
          Effect.trackDuration(credentialRenewalDuration, Duration.toMillis),
        ),
      { signal },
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
      state: metadata.expires_at > now ? "healthy" : "waiting",
      ...(metadata.expires_at <= now && { reason: "credential_expired" }),
      generation: metadata.generation,
      expires_at: metadata.expires_at,
      renew_after: metadata.renew_after,
      checked_at: now,
      cluster_uid: metadata.cluster_uid,
    });
  }
  private async renew(force: boolean, signal?: AbortSignal): Promise<CredentialHealth> {
    signal?.throwIfAborted();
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
        await this.issuer.verify(enrollment, signal);
        signal?.throwIfAborted();
        return this.healthy(metadata, this.clock());
      }
      this.metrics.attempted++;
      const candidate = await this.issuer.issue(enrollment, signal);
      signal?.throwIfAborted();
      const next = validateCandidate(candidate, enrollment, this.clock());
      await publishCredentials(this.state, candidate, next);
      this.metrics.renewed++;
      return this.healthy(next, this.clock());
    } catch (error) {
      if (error instanceof IssuerCleanupUncertain) {
        try {
          await this.retain({
            schema_version: 1,
            state: "waiting",
            reason: error.code,
            checked_at: this.clock(),
            generation: metadata?.generation ?? null,
            expires_at: metadata?.expires_at ?? null,
          });
          // Publish safe uncertainty while the uninterruptible action retains the lock.
          // A canceled caller must not release ownership of still-unconfirmed work.
        } finally {
          await error.stopped;
        }
      }
      if (signal?.aborted) this.metrics.canceled++;
      else this.metrics.failed++;
      signal?.throwIfAborted();
      const observed = this.clock();
      const reason = error instanceof CredentialError ? error.code : "invalid_candidate";
      const failures = Math.min((previous.failures ?? 0) + 1, 8);
      return this.retain({
        schema_version: 1,
        state:
          reason === "identity_conflict" || reason === "enrollment_revoked"
            ? reason
            : metadata && metadata.expires_at > observed
              ? "degraded"
              : "waiting",
        reason,
        failures,
        retry_at: Math.floor(observed + Math.min(300, 5 * 2 ** failures)),
        checked_at: Math.floor(observed),
        expires_at: metadata?.expires_at ?? null,
        generation: metadata?.generation ?? null,
      });
    }
  }
}
