import { spawn, type ChildProcess } from "node:child_process";
import { join } from "node:path";
import { connect } from "node:tls";
import type { RouterIdentity } from "./credentials.ts";
import { CrewError } from "../errors.ts";

/** A scoped Kubernetes forward, verified with native TLS rather than a health-shaped HTTP reply. */
export class ControllerRoute {
  private child?: ChildProcess;
  private flight?: Promise<void>;
  private closed = false;

  constructor(
    readonly state: string,
    readonly api: number,
    readonly router: number,
  ) {}

  close() {
    this.closed = true;
    this.child?.kill();
    this.child = undefined;
  }

  private async reachable(identity: RouterIdentity) {
    const probe = (port: number, servername: string) =>
      new Promise<boolean>((resolve) => {
        const socket = connect({ ...identity, host: "127.0.0.1", port, servername });
        const done = (value: boolean) => {
          socket.destroy();
          resolve(value);
        };
        socket.setTimeout(700, () => done(false));
        socket.once("secureConnect", () => done(socket.authorized));
        socket.once("error", () => done(false));
      });
    const results = await Promise.all([
      probe(this.api, "api.ate-system.svc"),
      probe(this.router, "atenet-router.ate-system.svc"),
    ]);
    return results.every(Boolean);
  }

  async ensure(identity: RouterIdentity) {
    if (this.closed) throw new CrewError("SANDBOX_STOPPED", "The controller route is closed");
    if (!this.flight)
      this.flight = this.open(identity).finally(() => {
        this.flight = undefined;
      });
    await this.flight;
  }

  private async open(identity: RouterIdentity) {
    if (await this.reachable(identity)) return;
    if (this.closed) throw new CrewError("SANDBOX_STOPPED", "The controller route is closed");
    if (!this.child || this.child.exitCode !== null || this.child.signalCode !== null) {
      this.child = spawn(
        "kubectl",
        [
          "--kubeconfig",
          join(this.state, "client/kubeconfig"),
          "--request-timeout=10s",
          "-n",
          "abra-client",
          "port-forward",
          "--address=127.0.0.1",
          "pod/controller-tunnel",
          this.api + ":8443",
          this.router + ":8444",
        ],
        { stdio: "ignore" },
      );
      this.child.on("error", () => {});
      this.child.unref();
    }
    const deadline = Date.now() + 10000;
    while (!this.closed && Date.now() < deadline) {
      if (await this.reachable(identity)) return;
      await new Promise((done) => setTimeout(done, 150));
    }
    throw new CrewError(
      "SANDBOX_CREDENTIAL_WAIT",
      "The scoped sandbox route is reconnecting. Check the enrolled tunnel pod and loopback port availability.",
      { submitted: false, credential_health: { state: "waiting", reason: "route_unavailable" } },
    );
  }
}
