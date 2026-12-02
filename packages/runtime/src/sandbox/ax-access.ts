import { execFile, spawn, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { connect } from "node:net";
import type { AxEnvironment } from "../config/contracts.ts";
import { CrewError } from "../errors.ts";

import { localEnrollment, observeLocal } from "./ax-local.ts";

const run = promisify(execFile);
type Environment = typeof AxEnvironment.Type;

/** Owns one loopback forward. Its kubeconfig grants routine access, never installation authority. */
export class AxAccess {
  private child?: ChildProcess;
  private flight?: Promise<void>;
  private closed = false;
  constructor(readonly environment: Environment) {}

  close() {
    this.closed = true;
    this.child?.kill();
    this.child = undefined;
  }

  async ready() {
    if (this.closed) throw new CrewError("SANDBOX_STOPPED", "AX access is closed");
    if (!this.flight)
      this.flight = this.open().finally(() => {
        this.flight = undefined;
      });
    await this.flight;
  }

  private reachable() {
    return new Promise<boolean>((resolve) => {
      const socket = connect(this.environment.ax_port, "127.0.0.1");
      const finish = (ready: boolean) => {
        socket.destroy();
        resolve(ready);
      };
      socket.setTimeout(500, () => finish(false));
      socket.once("connect", () => finish(true));
      socket.once("error", () => finish(false));
    });
  }

  private async open() {
    const e = this.environment;
    await localEnrollment(e);
    const args = ["--kubeconfig", join(e.state_directory, "client/kubeconfig")];
    let uid: string;
    try {
      uid = (
        await run(
          "kubectl",
          [
            ...args,
            "--request-timeout=5s",
            "get",
            "namespace",
            e.namespace ?? "ax-system",
            "-o",
            "jsonpath={.metadata.uid}",
          ],
          { timeout: 6000, maxBuffer: 4096 },
        )
      ).stdout.trim();
    } catch {
      await observeLocal(e);
      throw new CrewError(
        "AX_CREDENTIAL_WAIT",
        "Cannot validate the AX installation with its routine identity. Check enrollment and namespace-read permission.",
      );
    }
    if (!uid || uid !== e.installation_uid)
      throw new CrewError(
        "SANDBOX_IDENTITY",
        "The AX installation identity changed. Preserve its resources and reconcile the recorded installation before retrying.",
      );
    if (await this.reachable()) return;
    if (!this.child || this.child.exitCode !== null || this.child.signalCode !== null) {
      this.child = spawn(
        "kubectl",
        [
          ...args,
          "--request-timeout=10s",
          "-n",
          e.namespace ?? "ax-system",
          "port-forward",
          "--address=127.0.0.1",
          "service/ax-server",
          e.ax_port + ":8080",
        ],
        { stdio: "ignore" },
      );
      this.child.on("error", () => {});
      this.child.unref();
    }
    const deadline = Date.now() + 10000;
    while (!this.closed && Date.now() < deadline) {
      if (await this.reachable()) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new CrewError(
      "AX_UNAVAILABLE",
      "The AX server route is unavailable. Check its service, port-forward permission and loopback port.",
    );
  }
}
