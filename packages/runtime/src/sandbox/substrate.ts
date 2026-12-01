import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createHmac, X509Certificate } from "node:crypto";
import { actorClient } from "./actor-connection.ts";
import { actorRouter, connectActorTunnel } from "./actor-tunnel.ts";
import type { Socket } from "node:net";
import type { PreviewTunnel } from "./preview-gateway.ts";
import { Effect, Schema } from "effect";
import { type OpenCodeClient } from "@opencode/client/effect";
import { ActorUid } from "@abracode/contracts/workflow/worker-report";
import { SubstrateEnvironment } from "../config/contracts.ts";
import { CrewError } from "../domain.ts";
import { sha256Json } from "../digest.ts";
import { nativeError } from "../opencode/native-call.ts";
import { SandboxAccess } from "./access.ts";
import type { AxCustody } from "../storage/contracts.ts";

type Environment = typeof SubstrateEnvironment.Type;
const space = "abra-lightweight";
const Metadata = Schema.Struct({ name: Schema.String, uid: ActorUid });
const Actor = Schema.Struct({
  metadata: Metadata,
  actorTemplate: Schema.Struct({ name: Schema.String, atespace: Schema.String }),
  status: Schema.Struct({ state: Schema.String }),
});
const Template = Schema.Struct({
  metadata: Metadata,
  containers: Schema.Array(Schema.Json),
  resources: Schema.optional(Schema.Json),
  workerSelector: Schema.optional(Schema.Json),
  snapshotConfig: Schema.optional(Schema.Json),
  volumes: Schema.optional(Schema.Json),
});
const BaseTemplate = Schema.Struct({
  containers: Schema.Array(Schema.Struct({ image: Schema.String })),
  resources: Schema.optional(Schema.Json),
  workerSelector: Schema.optional(Schema.Json),
  status: Schema.optional(
    Schema.Struct({
      goldenSnapshotStatus: Schema.optional(
        Schema.Struct({
          goldenTag: Schema.optional(Schema.Struct({ name: Schema.String })),
        }),
      ),
    }),
  ),
});
/** Canonically hashed provisioning input; optional identity attributes retain their original omission. */
type IdentityValue =
  | Schema.Json
  | readonly IdentityValue[]
  | { readonly [key: string]: IdentityValue | undefined };
export type ProvisionIdentity = Readonly<Record<string, IdentityValue | undefined>>;
export const actorName = (identity: ProvisionIdentity) =>
  "abra-" + sha256Json(identity).slice(0, 44);
export type WorkerConfiguration = {
  readonly agent?: Readonly<
    Record<
      string,
      {
        readonly description: string;
        readonly mode: string;
        readonly prompt?: string;
        readonly permissions?: readonly {
          readonly action: string;
          readonly resource: string;
          readonly effect: "allow" | "deny" | "ask";
        }[];
      }
    >
  >;
};
export type ActorIdentity = {
  readonly name: string;
  readonly uid: string;
  readonly ax?: typeof AxCustody.Type;
};
export type RetainedActor = ActorIdentity & { readonly template_uid?: string };
export type WorkerTemplate = {
  readonly metadata: { readonly name: string; readonly atespace: string };
  readonly containers: readonly Schema.Json[];
  readonly resources?: Schema.Json;
  readonly workerSelector?: Schema.Json;
  readonly snapshotConfig?: Schema.Json;
  readonly volumes?: Schema.Json;
};
export const workerTemplateFields = [
  "containers",
  "resources",
  "workerSelector",
  "snapshotConfig",
  "volumes",
] as const;
const Hostnames = Schema.Array(
  Schema.String.check(Schema.isPattern(/^[a-z0-9][a-z0-9.-]*$/)),
).check(Schema.isMaxLength(32));
const listActors = Schema.decodeUnknownSync(
  Schema.Struct({ actors: Schema.optional(Schema.Array(Actor)) }),
);
const run = promisify(execFile);
const fail = () =>
  new CrewError(
    "SANDBOX_UNAVAILABLE",
    "Could not contact the assigned Substrate runtime with its controller identity",
  );
export const sandboxIO = <A>(f: () => Promise<A>) =>
  Effect.tryPromise({ try: f, catch: (error) => (error instanceof CrewError ? error : fail()) });

export class Substrate {
  protected readonly space: string = space;
  protected readonly nativePort: number = 80;
  readonly access: SandboxAccess;
  private readonly ownsAccess: boolean;
  constructor(
    readonly environment: Environment,
    access?: SandboxAccess,
  ) {
    this.access = access ?? new SandboxAccess();
    this.ownsAccess = !access;
  }
  close() {
    if (this.ownsAccess) this.access.close();
  }
  private get clientDir() {
    return join(this.environment.state_directory, "client");
  }
  private args(args: string[]) {
    return [
      "--kubeconfig",
      join(this.clientDir, "kubeconfig"),
      "--endpoint",
      "127.0.0.1:" + (this.environment.api_port ?? 18443),
      "--token-file",
      join(this.clientDir, "api.token"),
      ...args,
    ];
  }
  protected async api(args: string[], input?: unknown, timeout = 90000) {
    await this.access.ready(this.environment);
    const file = join(this.environment.state_directory, "bin/kubectl-ate");
    if (input === undefined) {
      try {
        return (await run(file, this.args(args), { timeout, maxBuffer: 4 * 1024 * 1024 })).stdout;
      } catch (cause) {
        const detail =
          cause instanceof Error && "stderr" in cause
            ? String(cause.stderr).split("\n")[0].slice(0, 320)
            : "request failed";
        throw new CrewError(
          "SANDBOX_UNAVAILABLE",
          `Substrate ${args.slice(0, 2).join(" ")} failed: ${detail}`,
        );
      }
    }
    await new Promise<void>((resolve, reject) => {
      const child = spawn(file, this.args(args), {
        stdio: ["pipe", "ignore", "ignore"],
        timeout: 90000,
      });
      child.on("error", reject);
      child.on("close", (code) => (code === 0 ? resolve() : reject(fail())));
      child.stdin.on("error", reject);
      child.stdin.end(JSON.stringify(input));
    });
    return "";
  }
  async listActorStates() {
    const result = await this.api(
      ["get", "actors", "-a", this.space, "-o", "json"],
      undefined,
      6000,
    );
    const actor = Schema.Struct({
      metadata: Metadata,
      status: Schema.Struct({
        state: Schema.String,
        workerAssignment: Schema.optional(Schema.Struct({ workerPod: Schema.String })),
      }),
    });
    const { actors } = Schema.decodeUnknownSync(
      Schema.Struct({ actors: Schema.optional(Schema.Array(actor)) }),
    )(JSON.parse(result));
    return (actors ?? [])
      .map(({ metadata, status }) => ({
        name: metadata.name,
        uid: metadata.uid,
        status: status.state.replace(/^ACTOR_STATE_/, "").toLowerCase(),
        ...(status.workerAssignment && { worker: status.workerAssignment.workerPod }),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  async listWorkerPods() {
    await this.access.credentials(this.environment).ensure();
    const result = await run(
      "kubectl",
      [
        "--kubeconfig",
        join(this.clientDir, "kubeconfig"),
        "--request-timeout=5s",
        "get",
        "pods",
        "-n",
        "abra-workers",
        "-l",
        "ate.dev/worker-pool",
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
  protected async password(name: string) {
    return createHmac("sha256", await readFile(join(this.clientDir, "actor.key")))
      .update(name)
      .digest("hex");
  }
  async get(name: string, timeout = 90000) {
    const actor = Schema.decodeUnknownSync(Actor)(
      JSON.parse(
        await this.api(["get", "actor", name, "-a", this.space, "-o", "json"], undefined, timeout),
      ),
    );
    if (
      actor.metadata.name !== name ||
      actor.actorTemplate.name !== name ||
      actor.actorTemplate.atespace !== this.space
    )
      throw new CrewError(
        "SANDBOX_IDENTITY",
        "Substrate returned a different actor or template. Reconcile the recorded assignment before retrying.",
      );
    return actor;
  }
  async assertRunning(actor: ActorIdentity) {
    const current = await this.get(actor.name, 4000);
    if (current.metadata.uid !== actor.uid || current.status.state !== "ACTOR_STATE_RUNNING")
      throw new CrewError(
        "SANDBOX_IDENTITY",
        "The writer actor changed or stopped. Reconcile the assignment before previewing.",
      );
  }
  async previewTunnel(
    actor: ActorIdentity,
    port: number,
    signal: AbortSignal,
  ): Promise<PreviewTunnel> {
    const router = actorRouter("https://127.0.0.1:" + (this.environment.router_port ?? 18444), () =>
      this.access.credentials(this.environment).identity(),
    );
    let socket: Socket | undefined;
    const close = () => {
      socket?.destroy();
      void router.destroy();
      signal.removeEventListener("abort", close);
    };
    signal.addEventListener("abort", close, { once: true });
    try {
      signal.throwIfAborted();
      socket = await connectActorTunnel(
        router,
        this.space + "/" + actor.name,
        port,
        () => this.assertRunning(actor),
        signal,
      );
      return { socket, close };
    } catch (error) {
      close();
      throw error;
    }
  }
  async provision(
    identity: ProvisionIdentity,
    config: WorkerConfiguration,
    verifier = false,
    retained?: RetainedActor,
  ): Promise<ActorIdentity & { readonly template_uid: string; readonly template: string }> {
    const name = actorName(identity);
    if (retained) {
      if (retained.name !== name || (await this.get(name)).metadata.uid !== retained.uid)
        throw new CrewError("SANDBOX_IDENTITY", "The retained actor has changed");
    }
    const base = Schema.decodeUnknownSync(BaseTemplate)(
      JSON.parse(
        await this.api([
          "get",
          "actor-template",
          this.environment.template,
          "-a",
          this.space,
          "-o",
          "json",
        ]),
      ),
    );
    if (!base.status?.goldenSnapshotStatus?.goldenTag?.name)
      throw new CrewError(
        "SANDBOX_TEMPLATE",
        "Pinned worker template has no ready golden snapshot. Check template status and available Substrate worker capacity, then retry.",
      );
    if (
      base.containers?.length !== 1 ||
      !/^localhost\/abra-worker@sha256:[0-9a-f]{64}$/.test(base.containers[0].image) ||
      "worker-" + base.containers[0].image.split("@sha256:")[1].slice(0, 48) !==
        this.environment.template
    )
      throw new CrewError(
        "SANDBOX_TEMPLATE",
        "The configured template does not match its worker image digest. Publish the pinned image and select its template.",
      );
    const { provider, ca } = await this.workerProvider(verifier);
    const spec = {
      metadata: { atespace: this.space, name },
      workerSelector: base.workerSelector,
      resources: base.resources,
      snapshotConfig: {
        preferredFidelity: "SNAPSHOT_FIDELITY_MEMORY",
        goldenSnapshotConfig: { mode: "GOLDEN_SNAPSHOT_MODE_DISABLED" },
      },
      containers: [
        {
          name: "opencode",
          image: base.containers[0].image,
          command: [
            "/bin/sh",
            "-ec",
            (ca ? 'printf %s "$ABRA_PROVIDER_CA" > "$NODE_EXTRA_CA_CERTS"; ' : "") +
              'printf %s "$ABRA_CONFIG" > /tmp/abra-worker.json; exec opencode serve --hostname 0.0.0.0 --port 80',
          ],
          env: [
            { name: "OPENCODE_CONFIG", value: "/tmp/abra-worker.json" },
            ...(ca
              ? [
                  { name: "ABRA_PROVIDER_CA", value: ca.toString() },
                  { name: "NODE_EXTRA_CA_CERTS", value: "/tmp/abra-provider-ca.pem" },
                ]
              : []),
            {
              name: "ABRA_CONFIG",
              value: JSON.stringify({
                ...config,
                plugins: ["/opt/abra/plugin"],
                providers: provider.providers ?? {},
              }),
            },
            { name: "OPENCODE_SERVER_PASSWORD", value: await this.password(name) },
          ],
        },
      ],
    };
    const existing = await this.ensureWorkerTemplate(spec, retained);
    const actors = listActors(
      JSON.parse(await this.api(["get", "actors", "-a", this.space, "-o", "json"])),
    );
    if (!actors.actors?.some((a) => a.metadata.name === name))
      await this.api(["create", "actor", name, "-a", this.space, "--template", name]);
    const actor = await this.get(name);
    if (actor.status.state === "ACTOR_STATE_SUSPENDED") {
      const rules = [
        ...(provider.hostnames?.length
          ? [{ http: { hostnames: provider.hostnames, ports: { numbers: [80] } } }]
          : []),
        ...(provider.tls_hostnames?.length
          ? [{ tlsPassthrough: { hostnames: provider.tls_hostnames, ports: { numbers: [443] } } }]
          : []),
      ];
      if (rules.length) {
        // The pinned CLI returns success with empty stdout for a missing policy.
        const current = await this.api([
          "get",
          "egress-policy",
          name,
          "-a",
          this.space,
          "-o",
          "json",
        ]);
        const existingRules = current.trim()
          ? Schema.decodeUnknownSync(Schema.Struct({ rules: Schema.Array(Schema.Json) }))(
              JSON.parse(current),
            ).rules
          : undefined;
        if (existingRules === undefined)
          await this.api(["create", "egress-policy", name, "-a", this.space, "-f", "-"], { rules });
        else if (sha256Json(existingRules) !== sha256Json(rules))
          throw new CrewError(
            "SANDBOX_IDENTITY",
            "Actor egress differs from the configured provider hosts",
          );
      }
    }
    return {
      name,
      uid: actor.metadata.uid,
      template_uid: existing.metadata.uid,
      template: this.environment.template,
    };
  }
  protected async workerProvider(verifier = false) {
    const settings = verifier
      ? {}
      : await readFile(join(this.clientDir, "provider.json"), "utf8")
          .then((s) => JSON.parse(s))
          .catch((err: NodeJS.ErrnoException) => {
            if (err.code === "ENOENT") return {};
            throw err;
          });
    const provider = Schema.decodeUnknownSync(
      Schema.Struct({
        providers: Schema.optional(Schema.Record(Schema.String, Schema.Json)),
        hostnames: Schema.optional(Hostnames),
        tls_hostnames: Schema.optional(Hostnames),
        tls_ca_pem: Schema.optional(Schema.String.check(Schema.isMaxLength(16384))),
      }),
      { onExcessProperty: "error" },
    )(settings);
    const ca = provider.tls_ca_pem ? new X509Certificate(provider.tls_ca_pem) : undefined;
    if (ca && !ca.ca)
      throw new CrewError("SANDBOX_PROVIDER", "Provider trust anchor must be a CA certificate");
    return { provider, ca };
  }
  protected async ensureWorkerTemplate(spec: WorkerTemplate, retained?: { template_uid?: string }) {
    const name = spec.metadata.name;
    const templates = Schema.decodeUnknownSync(
      Schema.Struct({
        actorTemplates: Schema.optional(Schema.Array(Schema.Struct({ metadata: Metadata }))),
      }),
    )(JSON.parse(await this.api(["get", "actor-templates", "-a", this.space, "-o", "json"])));
    if (!templates.actorTemplates?.some((t) => t.metadata.name === name)) {
      if (retained?.template_uid)
        throw new CrewError("SANDBOX_IDENTITY", "The retained worker template is missing");
      try {
        await this.api(["create", "actor-template", "-f", "-"], spec);
      } catch (error) {
        // A concurrent identical create or a lost reply is resolved by the immutable
        // read below. Never issue a second create after an uncertain result.
        try {
          await this.api(["get", "actor-template", name, "-a", this.space, "-o", "json"]);
        } catch {
          throw error;
        }
      }
    }
    const existing = Schema.decodeUnknownSync(Template)(
      JSON.parse(await this.api(["get", "actor-template", name, "-a", this.space, "-o", "json"])),
    );
    if (retained?.template_uid && existing.metadata.uid !== retained.template_uid)
      throw new CrewError("SANDBOX_IDENTITY", "The retained template UID has changed");
    if (
      workerTemplateFields.some(
        (field) => sha256Json({ value: existing[field] }) !== sha256Json({ value: spec[field] }),
      )
    )
      throw new CrewError(
        "SANDBOX_IDENTITY",
        "Retained actor template differs from the assigned worker",
      );
    return existing;
  }
  async resume(actor: ActorIdentity) {
    const current = await this.get(actor.name);
    if (current.metadata.uid !== actor.uid)
      throw new CrewError("SANDBOX_IDENTITY", "The assigned actor has been replaced");
    if (current.status.state === "ACTOR_STATE_SUSPENDED") {
      for (let attempt = 0; ; attempt++) {
        try {
          await this.api(["resume", "actor", actor.name, "-a", this.space]);
          break;
        } catch (error) {
          if (
            !(error instanceof CrewError) ||
            !error.message.includes("ResourceExhausted") ||
            attempt >= 8
          )
            throw error;
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
    }
    for (let attempt = 0; attempt < 40; attempt++) {
      const after = await this.get(actor.name);
      if (after.metadata.uid !== actor.uid)
        throw new CrewError("SANDBOX_IDENTITY", "Actor UID changed while confirming resumption");
      if (after.status.state === "ACTOR_STATE_RUNNING") return;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new CrewError(
      "SANDBOX_STOPPED",
      "The assigned actor did not confirm resumption. Check Substrate capacity and retry.",
    );
  }
  async suspend(actor: ActorIdentity) {
    const current = await this.get(actor.name);
    if (current.metadata.uid !== actor.uid) throw fail();
    if (current.status.state !== "ACTOR_STATE_SUSPENDED") {
      await this.api([
        "suspend",
        "actor",
        actor.name,
        "-a",
        this.space,
        "--mode",
        "sync",
        "-o",
        "json",
      ]);
    }
    for (let attempt = 0; attempt < 20; attempt++) {
      const after = await this.get(actor.name);
      if (after.metadata.uid !== actor.uid)
        throw new CrewError("SANDBOX_IDENTITY", "Actor UID changed while confirming suspension");
      if (after.status.state === "ACTOR_STATE_SUSPENDED") return;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new CrewError(
      "SANDBOX_STOP_UNCONFIRMED",
      "The assigned actor did not confirm suspension",
    );
  }
  async retire(actor: ActorIdentity & { template_uid: string }) {
    const actors = listActors(
      JSON.parse(await this.api(["get", "actors", "-a", this.space, "-o", "json"])),
    );
    const current = actors.actors?.find((a) => a.metadata.name === actor.name);
    if (current) {
      if (current.metadata.uid !== actor.uid)
        throw new CrewError("SANDBOX_IDENTITY", "A replacement actor occupies the retained name");
      await this.suspend(actor);
      await this.api(["delete", "actor", actor.name, "-a", this.space]);
    }
    await this.retireWorkerTemplate(actor);
  }
  protected async retireWorkerTemplate(actor: ActorIdentity & { template_uid: string }) {
    const templates = Schema.decodeUnknownSync(
      Schema.Struct({
        actorTemplates: Schema.optional(Schema.Array(Schema.Struct({ metadata: Metadata }))),
      }),
    )(JSON.parse(await this.api(["get", "actor-templates", "-a", this.space, "-o", "json"])));
    const template = templates.actorTemplates?.find((t) => t.metadata.name === actor.name);
    if (template) {
      if (template.metadata.uid !== actor.template_uid)
        throw new CrewError("SANDBOX_IDENTITY", "The retained template UID changed");
      await this.api(["delete", "actor-template", actor.name, "-a", this.space]);
    }
  }
  protected async assertClientIdentity(actor: ActorIdentity) {
    const current = await this.get(actor.name);
    if (current.metadata.uid !== actor.uid)
      throw new CrewError(
        "SANDBOX_IDENTITY",
        "The assigned actor was replaced. Reconcile the issue before sending more work.",
      );
    if (current.status.state !== "ACTOR_STATE_RUNNING")
      throw new CrewError(
        "SANDBOX_STOPPED",
        "The assigned actor is stopped. Resume the issue before sending work.",
      );
  }
  client(actor: ActorIdentity) {
    return Effect.gen({ self: this }, function* () {
      const { name } = actor;
      const password = yield* sandboxIO(() => this.password(name));
      return yield* actorClient(
        "https://127.0.0.1:" + (this.environment.router_port ?? 18444),
        this.space + "/" + name,
        () => this.access.credentials(this.environment).identity(),
        password,
        () => this.assertClientIdentity(actor),
        this.nativePort,
      );
    });
  }
  withClient<A>(
    actor: ActorIdentity,
    use: (client: OpenCodeClient) => Effect.Effect<A, CrewError>,
  ) {
    return Effect.scoped(
      this.client(actor).pipe(Effect.flatMap(use), Effect.mapError(nativeError)),
    );
  }
}
