import type { AxEnvironment } from "../config/contracts.ts";
import { CrewError } from "../errors.ts";
import { SandboxCredentials } from "./credentials.ts";
import { ControllerRoute } from "./controller-route.ts";
import { AxAccess } from "./ax-access.ts";
import { AxApi } from "./ax-api.ts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { Schema } from "effect";
import { observeAxInputs } from "./ax-observations.ts";
import { observeLocal } from "./ax-local.ts";
const run = promisify(execFile);

type Environment = Pick<typeof AxEnvironment.Type, "state_directory" | "api_port" | "router_port">;
/** Application-scoped local transport ownership; no actor lifecycle authority. */
export class SandboxAccess {
  private readonly materials = new Map<string, SandboxCredentials>();
  private readonly routes = new Map<string, ControllerRoute>();
  private readonly axRoutes = new Map<string, AxAccess>();
  private closed = false;
  private readonly apis = new Map<string, AxApi>();
  credentials(environment: Environment) {
    if (this.closed) throw new CrewError("SANDBOX_STOPPED", "Sandbox access is closed");
    const state = environment.state_directory;
    let material = this.materials.get(state);
    if (!material) {
      material = new SandboxCredentials(state);
      this.materials.set(state, material);
    }
    return material;
  }
  async ready(environment: Environment) {
    const material = this.credentials(environment);
    if (!(await material.ensure())) return;
    if (this.closed) throw new CrewError("SANDBOX_STOPPED", "Sandbox access is closed");
    const api = environment.api_port ?? 18443,
      router = environment.router_port ?? 18444;
    const key = JSON.stringify([environment.state_directory, api, router]);
    let route = this.routes.get(key);
    if (!route) {
      route = new ControllerRoute(environment.state_directory, api, router);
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
      environment.ax_port,
    ]);
    let route = this.axRoutes.get(key);
    if (!route) {
      route = new AxAccess(environment);
      this.axRoutes.set(key, route);
    }
    await route.ready();
  }
  axApi(environment: typeof AxEnvironment.Type) {
    if (this.closed) throw new CrewError("SANDBOX_STOPPED", "AX access is closed");
    const key = JSON.stringify([
      environment.state_directory,
      environment.installation_uid,
      environment.ax_port,
    ]);
    let api = this.apis.get(key);
    if (!api) {
      api = new AxApi(environment.ax_port);
      this.apis.set(key, api);
    }
    return api;
  }
  async qualificationInputs(environment: typeof AxEnvironment.Type) {
    await this.ready(environment);
    const command = async (bin: string, args: string[]) =>
      (await run(bin, args, { timeout: 6000, maxBuffer: 1024 * 1024 })).stdout;
    const kube = [
      "--kubeconfig",
      join(environment.state_directory, "client/kubeconfig"),
      "--request-timeout=5s",
    ];
    return observeAxInputs(
      environment,
      (args) => command("kubectl", [...kube, ...args]),
      (args) =>
        command(join(environment.state_directory, "bin/kubectl-ate"), [
          "--kubeconfig",
          join(environment.state_directory, "client/kubeconfig"),
          "--token-file",
          join(environment.state_directory, "client/api.token"),
          "--endpoint",
          "127.0.0.1:" + (environment.api_port ?? 18443),
          ...args,
        ]),
    );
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
          "127.0.0.1:" + (environment.api_port ?? 18443),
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
    for (const api of this.apis.values()) api.close();
    this.apis.clear();
    for (const route of this.routes.values()) route.close();
    for (const route of this.axRoutes.values()) route.close();
    this.routes.clear();
    this.axRoutes.clear();
    this.materials.clear();
  }
}
