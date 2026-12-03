import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Schema } from "effect";
import { CrewError } from "../errors.ts";
import { CredentialHealth as Health } from "./credential-material.ts";
import { CredentialManager } from "./credential-renewal.ts";

export type CredentialHealth = Health;
const decodeHealth = Schema.decodeUnknownSync(Health);
export type RouterIdentity = { cert: Buffer; key: Buffer; ca: Buffer; servername: string };

/** Owns only scoped client material; administration stays in the fixed platform helper. */
export class SandboxCredentials {
  private readonly owner = new AbortController();
  close() {
    this.owner.abort();
  }
  private flight?: Promise<CredentialHealth | undefined>;
  private cached?: CredentialHealth;
  private checked = 0;

  constructor(
    readonly state: string,
    private readonly manager: Pick<CredentialManager, "ensure"> = new CredentialManager(state),
    private readonly nowSeconds: () => number = () => Date.now() / 1000,
    private readonly elapsedSeconds: () => number = () => performance.now() / 1000,
  ) {}

  private wait(health: CredentialHealth): never {
    throw new CrewError(
      health.state === "identity_conflict" ? "SANDBOX_IDENTITY" : "SANDBOX_CREDENTIAL_WAIT",
      health.state === "identity_conflict"
        ? "The enrolled sandbox identity changed; credential renewal is blocked."
        : "Sandbox authentication is waiting for platform credential renewal (" +
            (health.reason ?? health.state) +
            ").",
      { credential_health: health, submitted: false },
    );
  }

  async ensure(): Promise<CredentialHealth | undefined> {
    this.owner.signal.throwIfAborted();
    const now = this.nowSeconds();
    if (
      this.cached &&
      ["healthy", "degraded"].includes(this.cached.state) &&
      this.checked + 15 > this.elapsedSeconds() &&
      (this.cached.expires_at ?? 0) > now + 10 &&
      (this.cached.renew_after ?? this.cached.retry_at ?? 0) > now
    )
      return this.cached;
    if (!this.flight) {
      this.flight = this.refresh().finally(() => {
        this.flight = undefined;
      });
    }
    const health = await this.flight;
    this.owner.signal.throwIfAborted();
    if (health) {
      const observed = this.nowSeconds();
      this.cached = health;
      this.checked = this.elapsedSeconds();
      if (
        !["healthy", "degraded"].includes(health.state) ||
        (health.expires_at ?? 0) <= observed + 10
      )
        this.wait(health);
    }
    return health;
  }

  private async refresh() {
    try {
      await readFile(join(this.state, "client/credential-enrollment.json"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        if (
          await lstat(join(this.state, "client/metadata.json")).then(
            () => true,
            () => false,
          )
        )
          return {
            schema_version: 1 as const,
            state: "enrollment_revoked" as const,
            reason: "enrollment_revoked",
          };
        return undefined;
      }
      throw new CrewError("SANDBOX_CREDENTIAL_WAIT", "Cannot read sandbox credential enrollment");
    }
    try {
      return await this.manager.ensure(false, this.owner.signal);
    } catch {
      return {
        schema_version: 1 as const,
        state: "waiting" as const,
        reason: "issuer_unavailable",
      };
    }
  }

  async identity(): Promise<RouterIdentity> {
    await this.ensure();
    const directory = join(this.state, "client");
    const [cert, ca] = await Promise.all([
      readFile(join(directory, "client.pem")),
      readFile(join(directory, "ca.pem")),
    ]);
    return { cert, key: cert, ca, servername: "atenet-router.ate-system.svc" };
  }

  async health() {
    try {
      const health = decodeHealth(
        JSON.parse(await readFile(join(this.state, "client/credential-health.json"), "utf8")),
      );
      return ["healthy", "degraded"].includes(health.state) &&
        (health.expires_at ?? 0) <= this.nowSeconds()
        ? { ...health, state: "waiting" as const, reason: "credential_expired" }
        : health;
    } catch {
      return { schema_version: 1 as const, state: "enrollment_required" as const };
    }
  }
}
