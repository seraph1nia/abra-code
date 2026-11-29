import { execFile } from "node:child_process";
import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { Schema } from "effect";
import type { SubstrateEnvironment } from "../config/contracts.ts";
import { CrewError } from "../errors.ts";
import { ControllerRoute } from "./controller-route.ts";

type Environment = typeof SubstrateEnvironment.Type;
const Health = Schema.Struct({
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
});
export type CredentialHealth = typeof Health.Type;
const decodeHealth = Schema.decodeUnknownSync(Health);
const run = promisify(execFile);
export type RouterIdentity = { cert: Buffer; key: Buffer; ca: Buffer; servername: string };

/** Owns only scoped client material; administration stays in the fixed platform helper. */
export class SandboxCredentials {
  private flight?: Promise<CredentialHealth | undefined>;
  private cached?: CredentialHealth;
  private checked = 0;
  private readonly routes = new Map<string, ControllerRoute>();

  constructor(readonly state: string) {}

  close() {
    for (const route of this.routes.values()) route.close();
  }

  async ready(environment: Environment) {
    if (!(await this.ensure())) return;
    const api = environment.api_port ?? 18443;
    const router = environment.router_port ?? 18444;
    const key = api + ":" + router;
    let route = this.routes.get(key);
    if (!route) {
      route = new ControllerRoute(this.state, api, router);
      this.routes.set(key, route);
    }
    await route.ensure(await this.identity());
  }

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
    const now = Date.now() / 1000;
    if (
      this.cached &&
      ["healthy", "degraded"].includes(this.cached.state) &&
      this.checked + 15 > now &&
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
    if (health) {
      this.cached = health;
      this.checked = now;
      if (!["healthy", "degraded"].includes(health.state) || (health.expires_at ?? 0) <= now + 10)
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
      const { stdout } = await run(
        join(this.state, "bin/abra-credentials"),
        ["ensure", this.state],
        {
          timeout: 60000,
          maxBuffer: 32 * 1024,
        },
      );
      return decodeHealth(JSON.parse(stdout));
    } catch (error) {
      if (error instanceof Error && "stdout" in error && typeof error.stdout === "string") {
        try {
          return decodeHealth(JSON.parse(error.stdout));
        } catch {
          /* No raw helper output. */
        }
      }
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
        (health.expires_at ?? 0) <= Date.now() / 1000
        ? { ...health, state: "waiting" as const, reason: "credential_expired" }
        : health;
    } catch {
      return { schema_version: 1 as const, state: "enrollment_required" as const };
    }
  }
}

const owners = new Map<string, SandboxCredentials>();
export function sandboxCredentials(environment: Environment) {
  const state = environment.state_directory;
  let owner = owners.get(state);
  if (!owner) {
    owner = new SandboxCredentials(state);
    owners.set(state, owner);
  }
  return owner;
}
