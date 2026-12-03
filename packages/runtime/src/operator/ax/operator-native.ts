import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createConnection, createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Schema } from "effect";
import { privateCommand } from "../../sandbox/credential-material.ts";
import type { AxEnrollmentPlan } from "./ax-enrollment-contract.ts";

const Metadata = Schema.Struct({
  name: Schema.String,
  uid: Schema.optional(Schema.String),
  namespace: Schema.optional(Schema.String),
  resourceVersion: Schema.optional(Schema.String),
  labels: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  annotations: Schema.optional(Schema.Record(Schema.String, Schema.String)),
});
export type NativeObject = Readonly<Record<string, Schema.Json | undefined>> & {
  metadata: typeof Metadata.Type;
  kind?: string;
};
export function nativeObject(value: unknown): NativeObject {
  const body = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Json))(value);
  const metadata = Schema.decodeUnknownSync(Metadata)(body.metadata);
  const kind =
    body.kind === undefined ? undefined : Schema.decodeUnknownSync(Schema.String)(body.kind);
  return { ...body, metadata, kind };
}
export const documentKey = (value: NativeObject) =>
  `${value.kind}/${value.metadata.namespace ?? ""}/${value.metadata.name}`;

export async function availablePort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("No local observation port");
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}
async function listening(port: number) {
  return new Promise<boolean>((resolve) => {
    const socket = createConnection({ port, host: "127.0.0.1" });
    const finish = (ready: boolean) => {
      socket.destroy();
      resolve(ready);
    };
    socket.setTimeout(200, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}
export async function stopForward(child: ChildProcess) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill("SIGTERM");
  const kill = setTimeout(() => child.kill("SIGKILL"), 5000);
  try {
    await exited;
  } finally {
    clearTimeout(kill);
  }
}

/** Fixed operator transports. These administrator handles never enter runtime admission. */
export class KubeOperator {
  constructor(
    readonly kubeconfig: string,
    readonly context = "ax-local",
  ) {}
  kubeArgs(args: readonly string[]) {
    return ["kubectl", "--kubeconfig", this.kubeconfig, "--context", this.context, ...args];
  }
  k(args: string[], input?: string | Buffer, timeout = 15000, maxBuffer?: number) {
    return privateCommand(this.kubeArgs(args), input, timeout, maxBuffer);
  }
  async get(kind: string, name: string, namespace?: string): Promise<NativeObject | undefined> {
    const raw = await this.k([
      "get",
      kind,
      name,
      ...(namespace ? ["-n", namespace] : []),
      "--ignore-not-found",
      "-o",
      "json",
      "--request-timeout=10s",
    ]);
    return raw.toString().trim() ? nativeObject(JSON.parse(raw.toString())) : undefined;
  }
  async openForward(namespace: string, target: string, remote: number, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const port = await availablePort();
    signal?.throwIfAborted();
    const child = spawn(
      "kubectl",
      this.kubeArgs([
        "-n",
        namespace,
        "port-forward",
        "--address=127.0.0.1",
        target,
        `${port}:${remote}`,
      ]).slice(1),
      { stdio: "ignore" },
    );
    child.on("error", () => {});
    const deadline = performance.now() + 10000;
    try {
      while (!(await listening(port))) {
        signal?.throwIfAborted();
        if (
          !child.pid ||
          performance.now() >= deadline ||
          child.exitCode !== null ||
          child.signalCode !== null
        )
          throw Error("Native observation forward is unavailable");
        await delay(100, undefined, { signal });
      }
      signal?.throwIfAborted();
      return { port, close: () => stopForward(child) };
    } catch (error) {
      await stopForward(child);
      throw error;
    }
  }
}

export class EnrollmentNative extends KubeOperator {
  private forward?: Awaited<ReturnType<KubeOperator["openForward"]>>;
  private endpoint?: string;
  readonly cli: string;
  readonly ateCli: string;
  readonly cluster: string;
  constructor(readonly plan: AxEnrollmentPlan) {
    super(plan.admin_kubeconfig, plan.context ?? "ax-local");
    this.cli = plan.ax_cli ?? join(homedir(), ".ax/bin/ax");
    this.ateCli = plan.ate_cli ?? join(homedir(), ".ax/bin/kubectl-ate");
    this.cluster = plan.cluster ?? "ax-local";
  }
  ax(args: string[]) {
    return privateCommand(
      [
        "env",
        "KUBECONFIG=" + this.plan.admin_kubeconfig,
        this.cli,
        "--context",
        this.context,
        "-a",
        "default",
        ...args,
      ],
      undefined,
      180000,
    );
  }
  async ate(args: string[]) {
    if (!this.forward) {
      this.forward = await this.openForward("ate-system", "service/api", 443);
      const { port } = this.forward;
      this.endpoint = "127.0.0.1:" + port;
    }
    return privateCommand([
      this.ateCli,
      "--kubeconfig",
      this.plan.admin_kubeconfig,
      "--endpoint",
      this.endpoint!,
      ...args,
    ]);
  }
  async close() {
    if (this.forward) await this.forward.close();
  }
}
