import type { SubstrateEnvironment } from "../config/contracts.ts";
import { CrewError } from "../errors.ts";
import { SandboxCredentials } from "./credentials.ts";
import { ControllerRoute } from "./controller-route.ts";

type Environment = typeof SubstrateEnvironment.Type;
/** Application-scoped local transport ownership; no actor lifecycle authority. */
export class SandboxAccess {
  private readonly materials = new Map<string, SandboxCredentials>();
  private readonly routes = new Map<string, ControllerRoute>();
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
  close() {
    this.closed = true;
    for (const route of this.routes.values()) route.close();
    this.routes.clear();
    this.materials.clear();
  }
}
