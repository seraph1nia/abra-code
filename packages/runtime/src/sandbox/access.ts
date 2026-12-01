import type { SubstrateEnvironment, AxEnvironment } from "../config/contracts.ts";
import { CrewError } from "../errors.ts";
import { SandboxCredentials } from "./credentials.ts";
import { ControllerRoute } from "./controller-route.ts";
import { AxAccess } from "./ax-access.ts";

type Environment = typeof SubstrateEnvironment.Type;
/** Application-scoped local transport ownership; no actor lifecycle authority. */
export class SandboxAccess {
  private readonly materials = new Map<string, SandboxCredentials>();
  private readonly routes = new Map<string, ControllerRoute>();
  private readonly axRoutes = new Map<string, AxAccess>();
  private closed = false;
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
    await this.ready({ ...environment, mode: "substrate" });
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
  close() {
    this.closed = true;
    for (const route of this.routes.values()) route.close();
    for (const route of this.axRoutes.values()) route.close();
    this.routes.clear();
    this.axRoutes.clear();
    this.materials.clear();
  }
}
