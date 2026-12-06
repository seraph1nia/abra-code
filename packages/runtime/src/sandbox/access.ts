import { sha256Json } from "../digest.ts";
import type { AxEnvironment } from "../config/contracts.ts";
import { CrewError } from "../errors.ts";
import { SandboxCredentials } from "./credentials.ts";
import { CredentialManager } from "./credential-renewal.ts";
import { NativeEndpointProbe } from "./native-endpoints.ts";
import { connectAx, type AxConnection, type AxIdentity } from "@abracode/ax";
import { Clock, Effect, Result } from "effect";
import { readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { Schema } from "effect";
import { ClusterEndpoints } from "@abracode/contracts/config/cluster-endpoints";
import { observeAxInputs } from "./ax-observations.ts";
import { assertAxInstallation, observeLocal } from "./ax-local.ts";
const run = promisify(execFile);

type Environment = Pick<typeof AxEnvironment.Type, "state_directory" | "endpoints">;
/** Application-scoped local transport ownership; no actor lifecycle authority. */
export class SandboxAccess {
  constructor(
    readonly clock?: Clock.Clock,
    private readonly credentialUse: "maintain" | "observe" = "maintain",
  ) {}
  readonly metrics = { acquired: 0, reused: 0, joined: 0, active: 0 };
  private readonly materials = new Map<string, SandboxCredentials>();
  private readonly routes = new Map<string, NativeEndpointProbe>();
  private readonly enrolled = new Map<string, typeof ClusterEndpoints.Type>();
  endpoints(environment: Environment) {
    const endpoints = environment.endpoints ?? this.enrolled.get(environment.state_directory);
    if (!endpoints)
      throw new CrewError(
        "AX_ENROLLMENT_REQUIRED",
        "Enroll private endpoints for this installation.",
      );
    return endpoints;
  }
  private async loadEndpoints(environment: Environment) {
    if (environment.endpoints) return environment.endpoints;
    const raw = JSON.parse(
      await readFile(join(environment.state_directory, "client/endpoints.json"), "utf8"),
    );
    const enrollment = Schema.decodeUnknownSync(
      Schema.Struct({
        installation: Schema.String,
        endpoints: ClusterEndpoints,
      }),
    )(raw);
    if (
      "installation_uid" in environment &&
      environment.installation_uid !== enrollment.installation
    )
      throw new CrewError(
        "SANDBOX_IDENTITY",
        "Endpoint enrollment identifies another installation.",
      );
    this.enrolled.set(environment.state_directory, enrollment.endpoints);
    return enrollment.endpoints;
  }
  private closed = false;
  private readonly apis = new Map<string, AxConnection>();
  private readonly acquiring = new Map<string, Promise<AxConnection>>();
  private readonly tls = new Map<string, AxIdentity>();
  credentials(environment: Environment) {
    if (this.closed) throw new CrewError("SANDBOX_STOPPED", "Sandbox access is closed");
    const state = environment.state_directory;
    let material = this.materials.get(state);
    if (!material) {
      const nowSeconds = this.clock
        ? () => this.clock!.currentTimeMillisUnsafe() / 1000
        : () => Date.now() / 1000;
      const elapsedSeconds = this.clock
        ? () => Number(this.clock!.monotonicTimeNanosUnsafe()) / 1_000_000_000
        : () => performance.now() / 1000;
      const manager = new CredentialManager(state, undefined, nowSeconds);
      material = new SandboxCredentials(
        state,
        this.credentialUse === "observe" ? { ensure: () => manager.status() } : manager,
        nowSeconds,
        elapsedSeconds,
      );
      this.materials.set(state, material);
    }
    return material;
  }
  async ready(environment: Environment) {
    const material = this.credentials(environment);
    if (!(await material.ensure())) return;
    if (this.closed) throw new CrewError("SANDBOX_STOPPED", "Sandbox access is closed");
    const endpoints = await this.loadEndpoints(environment).catch((error) => {
      if (error instanceof CrewError) throw error;
      throw new CrewError(
        "AX_ENROLLMENT_REQUIRED",
        "Enroll private endpoints for this installation.",
      );
    });
    if (this.closed) throw new CrewError("SANDBOX_STOPPED", "Sandbox access is closed");
    const key = JSON.stringify([environment.state_directory, endpoints]);
    let route = this.routes.get(key);
    if (!route) {
      route = new NativeEndpointProbe(endpoints, this.clock);
      this.routes.set(key, route);
    }
    await route.ensure(await material.identity());
  }
  async axReady(environment: typeof AxEnvironment.Type) {
    try {
      await this.ready(environment);
    } catch (error) {
      // On transport failure, distinguish native stop/deletion/recreation using
      // bounded host observations. Successful calls do not poll Docker.
      await observeLocal(environment);
      throw error;
    }
    const key = JSON.stringify([
      environment.state_directory,
      environment.installation_uid,
      environment.namespace,
      this.endpoints(environment).ax,
    ]);
    await assertAxInstallation(environment);
    if (this.closed) throw new CrewError("SANDBOX_STOPPED", "AX access is closed");
    const endpoint = this.endpoints(environment).ax;
    const client = join(environment.state_directory, "client");
    const [cert, ca] = await Promise.all([
      readFile(join(client, "ax-client.pem")),
      readFile(join(client, "ax-ca.pem")),
    ]);
    if (this.closed) throw new CrewError("SANDBOX_STOPPED", "AX access is closed");
    this.tls.set(key, { cert, key: cert, ca, servername: endpoint.servername });
    if (!this.apis.has(key)) {
      let pending = this.acquiring.get(key);
      if (!pending) {
        pending = Effect.runPromise(
          connectAx(endpoint.url, () => this.tls.get(key)!).pipe(Effect.result),
        )
          .then((result) => {
            if (Result.isFailure(result))
              throw new CrewError(result.failure.code, result.failure.message);
            const api = result.success;
            if (this.closed) {
              api.close();
              throw new CrewError("SANDBOX_STOPPED", "AX access is closed");
            }
            this.apis.set(key, api);
            this.metrics.acquired++;
            this.metrics.active++;
            return api;
          })
          .finally(() => this.acquiring.delete(key));
        this.acquiring.set(key, pending);
      } else this.metrics.joined++;
      await pending;
    } else this.metrics.reused++;
  }
  axApi(environment: typeof AxEnvironment.Type) {
    if (this.closed) throw new CrewError("SANDBOX_STOPPED", "AX access is closed");
    const key = JSON.stringify([
      environment.state_directory,
      environment.installation_uid,
      environment.namespace,
      this.endpoints(environment).ax,
    ]);
    const api = this.apis.get(key);
    if (!api)
      throw new CrewError("AX_UNAVAILABLE", "Acquire the enrolled AX connection before use.");
    return api;
  }
  async qualificationInputs(
    environment: typeof AxEnvironment.Type,
  ): Promise<typeof import("./ax-contract.ts").AxInputs.Type> {
    await this.ready(environment);
    const command = async (bin: string, args: string[]) =>
      (await run(bin, args, { timeout: 6000, maxBuffer: 1024 * 1024 })).stdout;
    const kube = [
      "--kubeconfig",
      join(environment.state_directory, "client/kubeconfig"),
      "--request-timeout=5s",
    ];
    const inputs = await observeAxInputs(
      environment,
      (args) => command("kubectl", [...kube, ...args]),
      (args) =>
        command(join(environment.state_directory, "bin/kubectl-ate"), [
          "--kubeconfig",
          join(environment.state_directory, "client/kubeconfig"),
          "--token-file",
          join(environment.state_directory, "client/api.token"),
          "--endpoint",
          new URL(this.endpoints(environment).api.url).host,
          ...args,
        ]),
    );
    const ca = await readFile(join(environment.state_directory, "client/ax-ca.pem"));
    return {
      ...inputs,
      endpoints: sha256Json({ endpoints: this.endpoints(environment), ca: ca.toString("base64") }),
    };
  }
  /** Exceptional physical-absence observation, never resource management. */
  async actorExists(environment: typeof AxEnvironment.Type, name: string) {
    await this.ready(environment);
    try {
      const { stdout } = await run(
        join(environment.state_directory, "bin/kubectl-ate"),
        [
          "--kubeconfig",
          join(environment.state_directory, "client/kubeconfig"),
          "--token-file",
          join(environment.state_directory, "client/api.token"),
          "--endpoint",
          new URL(this.endpoints(environment).api.url).host,
          "get",
          "actors",
          "-a",
          environment.atespace,
          "-o",
          "json",
        ],
        { timeout: 6000, maxBuffer: 4 * 1024 * 1024 },
      );
      const value = Schema.decodeUnknownSync(
        Schema.Struct({
          actors: Schema.optional(
            Schema.Array(Schema.Struct({ metadata: Schema.Struct({ name: Schema.String }) })),
          ),
        }),
      )(JSON.parse(stdout));
      return value.actors?.some((actor) => actor.metadata.name === name) ?? false;
    } catch {
      throw new CrewError(
        "AX_CUSTODY_UNCERTAIN",
        "Cannot confirm physical resource absence. Preserve Task custody and inspect the original AX operation and underlying actor.",
      );
    }
  }
  async workerPods(environment: Environment) {
    await this.credentials(environment).ensure();
    const result = await run(
      "kubectl",
      [
        "--kubeconfig",
        join(join(environment.state_directory, "client"), "kubeconfig"),
        "--request-timeout=5s",
        "get",
        "pods",
        "-n",
        "ate-workers",
        "-l",
        "ate.dev/worker-pool=ax-workers",
        "-o",
        "json",
      ],
      { timeout: 6000, maxBuffer: 4 * 1024 * 1024 },
    );
    const pod = Schema.Struct({
      metadata: Schema.Struct({
        name: Schema.String,
        labels: Schema.Record(Schema.String, Schema.String),
        deletionTimestamp: Schema.optional(Schema.String),
      }),
      status: Schema.Struct({
        phase: Schema.optional(Schema.String),
        conditions: Schema.optional(
          Schema.Array(Schema.Struct({ type: Schema.String, status: Schema.String })),
        ),
      }),
    });
    const { items } = Schema.decodeUnknownSync(Schema.Struct({ items: Schema.Array(pod) }))(
      JSON.parse(result.stdout),
    );
    return items
      .map(({ metadata, status }) => ({
        name: metadata.name,
        pool: metadata.labels["ate.dev/worker-pool"],
        status: metadata.deletionTimestamp
          ? "terminating"
          : status.phase === "Running"
            ? status.conditions?.some((c) => c.type === "Ready" && c.status === "True")
              ? "ready"
              : "not ready"
            : (status.phase ?? "unknown").toLowerCase(),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  close() {
    this.closed = true;
    this.metrics.active = 0;
    for (const material of this.materials.values()) material.close();
    for (const api of this.apis.values()) api.close();
    this.apis.clear();
    this.tls.clear();
    for (const route of this.routes.values()) route.close();
    this.routes.clear();
    this.materials.clear();
  }
}
