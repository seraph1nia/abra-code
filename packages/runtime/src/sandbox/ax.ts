import type { Socket } from "node:net";
import type { PreviewTunnel } from "./preview-gateway.ts";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Schema, Effect, type Scope } from "effect";
import { Code, ConnectError } from "@connectrpc/connect";
import type { OpenCodeClient } from "@opencode/client/effect";
import { ActorUid } from "@abracode/contracts/workflow/worker-report";
import { AxEnvironment } from "../config/contracts.ts";
import { CrewError } from "../domain.ts";
import { sha256Json } from "../digest.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import { SandboxAccess } from "./access.ts";
import { actorClient } from "./actor-connection.ts";
import { actorRouter, connectActorTunnel } from "./actor-tunnel.ts";
import { nativeError } from "../opencode/native-call.ts";
import {
  nativeProtocolMarker,
  actorName,
  type ActorIdentity,
  type RetainedActor,
  type ProvisionIdentity,
  type WorkerConfiguration,
} from "./task.ts";
import type { AxApi } from "./ax-api.ts";

import {
  axRelease,
  AxResource as Resource,
  AxShared as Shared,
  AxQualification as Qualification,
  captureAx,
  publicAxProviders,
} from "./ax-contract.ts";
const revision = axRelease.ax_revision;
const Task = Schema.Struct({
  ...Resource.fields,
  status: Schema.Struct({
    actor: Schema.optional(Schema.String),
    actorUid: Schema.optional(Schema.String),
    state: Schema.String,
    conditions: Schema.optional(
      Schema.Array(
        Schema.Struct({
          type: Schema.String,
          status: Schema.String,
          reason: Schema.optional(Schema.String),
        }),
      ),
    ),
  }),
});
const Intent = Schema.Struct({
  version: Schema.Literal(axRelease.intent_version),
  revision: Schema.Literal(revision),
  operation: Schema.String,
  configuration: Schema.String,
  launch: Schema.String,
  profile_uid: ActorUid,
  workspace: Shared,
  gateway: Schema.optional(Shared),
});
type TaskValue = typeof Task.Type;
const identityError = (detail: string) =>
  new CrewError(
    "SANDBOX_IDENTITY",
    detail + ". Preserve the captured AX Task and reconcile ownership.",
  );
const capture = (resource: typeof Resource.Type) => captureAx(resource, sha256Json);
const launch = (task: TaskValue) => {
  const { config: _config, sessionId: _session, ...spec } = task.spec;
  return spec;
};

/** AX is the sole resource owner. This module owns only Abra's custody checks and native transport. */
export class Ax {
  readonly environment: typeof AxEnvironment.Type;
  readonly access: SandboxAccess;
  private readonly ownsAccess: boolean;
  constructor(
    environment: typeof AxEnvironment.Type,
    access?: SandboxAccess,
    private readonly api?: Pick<AxApi, "call">,
  ) {
    this.environment = Schema.decodeSync(AxEnvironment, {
      onExcessProperty: "error",
      reportInput: false,
    })(environment);
    this.access = access ?? new SandboxAccess();
    this.ownsAccess = !access;
  }
  close() {
    if (this.ownsAccess) this.access.close();
  }
  private async call(method: string, input: unknown, timeout = 90000) {
    const deadline = Date.now() + timeout;
    for (let attempt = 0; ; attempt++) {
      await this.access.axReady(this.environment);
      try {
        return await (this.api ?? this.access.axApi(this.environment)).call(
          method,
          input,
          Math.max(1, deadline - Date.now()),
        );
      } catch (cause) {
        const error = ConnectError.from(cause);
        // A dying external forward may still accept TCP after a server restart.
        // Re-observe bounded reads only. Never replay a mutating RPC.
        if (
          /^(Get|List)/.test(method) &&
          attempt < 2 &&
          Date.now() + 500 < deadline &&
          [
            Code.Unavailable,
            Code.Canceled,
            Code.Aborted,
            Code.Unknown,
            Code.Internal,
            Code.DeadlineExceeded,
          ].includes(error.code)
        ) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          continue;
        }
        if (error.code === Code.NotFound)
          throw new CrewError("AX_NOT_FOUND", "The original AX resource is absent");
        if ([Code.Unauthenticated, Code.PermissionDenied].includes(error.code))
          throw new CrewError(
            "AX_CREDENTIAL_WAIT",
            "AX denied the routine identity. Repair its enrollment and effective access before reconciling the original Task.",
          );
        if (error.code === Code.ResourceExhausted)
          throw new CrewError(
            "AX_CAPACITY_WAIT",
            "AX has no available capacity. Keep the original reservation and inspect worker capacity.",
          );
        throw new CrewError(
          "AX_OPERATION_UNCERTAIN",
          "AX did not confirm the original operation. Inspect its captured Task before retrying; no replacement was allocated.",
          { operation: method, rpc_code: Code[error.code] },
        );
      }
    }
  }
  private async resource(kind: "Workspace" | "Gateway", name: string) {
    const value = Schema.decodeUnknownSync(Resource)(
      await this.call("Get" + kind, { atespace: this.environment.atespace, name }),
    );
    if (value.metadata.name !== name || value.metadata.atespace !== this.environment.atespace)
      throw identityError("AX returned another resource");
    return value;
  }
  async get(name: string, timeout = 90000) {
    const value = Schema.decodeUnknownSync(Task)(
      await this.call("GetTask", { atespace: this.environment.atespace, name }, timeout),
    );
    if (
      value.metadata.name !== name ||
      value.metadata.atespace !== this.environment.atespace ||
      (value.status.actor && value.status.actor !== name)
    )
      throw identityError("AX returned another Task or actor");
    return value;
  }
  private intent(task: TaskValue) {
    try {
      return Schema.decodeUnknownSync(Schema.Struct({ abra: Intent }))(task.spec.config).abra;
    } catch {
      throw identityError("The Task has no supported AX launch receipt");
    }
  }
  private async custody(actor: RetainedActor) {
    const e = this.environment;
    if (actor.ax.installation_uid !== e.installation_uid || actor.ax.atespace !== e.atespace)
      throw identityError("The captured AX installation differs");
    const task = await this.get(actor.name);
    if (task.metadata.uid !== actor.ax.task_uid || task.status.actorUid !== actor.uid)
      throw identityError("The AX Task or actor incarnation changed");
    const intent = this.intent(task);
    if (sha256Json(launch(task)) !== intent.launch || actor.profile_uid !== intent.profile_uid)
      throw identityError("The captured Task launch configuration changed");
    return { task, intent };
  }
  private async shared(kind: "Workspace" | "Gateway", captured: typeof Shared.Type) {
    const value = await this.resource(kind, captured.name);
    if (value.metadata.uid !== captured.uid || sha256Json(value.spec) !== captured.spec_hash)
      throw identityError("The versioned AX " + kind + " changed");
  }
  private ready(task: TaskValue) {
    if (task.status.state === "TASK_STATE_QUEUED")
      throw new CrewError(
        "AX_CAPACITY_WAIT",
        `The original AX Task ${task.metadata.name} (${task.metadata.uid}) is queued; keep its reservation.`,
      );
    if (
      task.status.conditions?.some(
        (c) => c.type === "WorkspaceReady" && c.status === "False" && c.reason === "SetupFailed",
      )
    )
      throw new CrewError(
        "AX_WORKSPACE_SETUP",
        "The captured Workspace setup failed. Inspect its versioned recipe and preserve the original Task.",
      );
    return (
      task.status.state === "TASK_STATE_RUNNING" &&
      task.status.conditions?.some((c) => c.type === "Ready" && c.status === "True")
    );
  }
  async assertRunning(actor: ActorIdentity) {
    const { task } = await this.custody(actor);
    if (task.status.state === "TASK_STATE_SUSPENDED")
      throw new CrewError(
        "AX_TASK_SUSPENDED",
        "The original AX Task is stopped (suspended). Resume its retained assignment explicitly; no input was admitted.",
      );
    if (task.status.state !== "TASK_STATE_RUNNING")
      throw new CrewError(
        "SANDBOX_STOPPED",
        "The original AX Task is stopped; explicit resume is required.",
      );
    if (!this.ready(task))
      throw new CrewError(
        "AX_INITIALIZING",
        "AX has not confirmed Workspace and runner readiness. Preserve the reservation and inspect the original Task.",
      );
  }
  async qualification(commands = false, workspace?: typeof Resource.Type) {
    const e = this.environment;
    workspace ??= await this.resource("Workspace", e.workspace);
    let q: typeof Qualification.Type;
    try {
      q = Schema.decodeUnknownSync(Qualification)(
        JSON.parse(
          await readFile(
            join(e.state_directory, "ax/native", workspace.metadata.uid + ".json"),
            "utf8",
          ),
        ),
      );
    } catch {
      throw new CrewError(
        "AX_PROFILE_UNQUALIFIED",
        "Run AX qualification for this installation and versioned Workspace before admitting work.",
      );
    }
    const gateway = await this.resource("Gateway", e.gateway);
    const verification = e.verification_gateway
      ? await this.resource("Gateway", e.verification_gateway)
      : null;
    const inputs = await this.access.qualificationInputs(e);
    if (
      q.installation_uid !== e.installation_uid ||
      q.atespace !== e.atespace ||
      canonicalJSON(q.workspace) !== canonicalJSON(capture(workspace)) ||
      canonicalJSON(q.gateway) !== canonicalJSON(capture(gateway)) ||
      canonicalJSON(q.verification_gateway) !==
        canonicalJSON(verification && capture(verification)) ||
      canonicalJSON(q.inputs) !== canonicalJSON(inputs) ||
      !inputs.declarations.some((d) => d.key === "profile" && d.uid === q.profile_uid) ||
      !(commands ? q.workloads.commands : q.workloads.writer)
    )
      throw new CrewError(
        "AX_PROFILE_UNQUALIFIED",
        "The Workspace, Gateway, profile, enrollment or access declarations are not qualified for this workload; qualify the intended inputs.",
      );
    if (!publicAxProviders(q.providers))
      throw new CrewError(
        "AX_PROFILE_UNQUALIFIED",
        "Qualified provider credentials must use the ax-placeholder marker; publish actual credentials through the platform provider.",
      );
    return q;
  }
  async inspectResources() {
    const e = this.environment;
    return {
      workspace: await this.resource("Workspace", e.workspace),
      gateway: await this.resource("Gateway", e.gateway),
      verification_gateway: e.verification_gateway
        ? await this.resource("Gateway", e.verification_gateway)
        : null,
    };
  }
  async provision(
    identity: ProvisionIdentity,
    config: WorkerConfiguration,
    commands = false,
    retained?: RetainedActor,
  ) {
    const e = this.environment,
      name = actorName(identity);
    let task: TaskValue | undefined;
    try {
      task = await this.get(name);
    } catch (error) {
      if (!(error instanceof CrewError) || error.code !== "AX_NOT_FOUND") throw error;
    }
    if (!task) {
      if (retained) throw identityError("The retained AX Task is missing");
      if (await this.access.actorExists(e, name))
        throw identityError("An actor exists without its original AX Task receipt");
      const workspace = await this.resource("Workspace", e.workspace);
      const q = await this.qualification(commands, workspace);
      const gatewayName = commands ? e.verification_gateway : e.gateway;
      const gateway = gatewayName ? await this.resource("Gateway", gatewayName) : undefined;
      const spec = {
        workspace: { name: e.workspace },
        ...(gateway && { gateway: { name: gateway.metadata.name } }),
        commands: [
          "/bin/sh",
          "-ec",
          'umask 077; printf %s "$ABRA_CONFIG" > /tmp/abra-worker.json; exec opencode serve --hostname 0.0.0.0 --port 4096',
        ],
        env: [
          { name: "HOME", value: "/home/node" },
          { name: "OPENCODE_CONFIG", value: "/tmp/abra-worker.json" },
          { name: "OPENCODE_SERVER_PASSWORD", value: nativeProtocolMarker },
          {
            name: "ABRA_CONFIG",
            value: JSON.stringify({
              ...config,
              plugins: ["/opt/abra/plugin"],
              providers: commands ? {} : q.providers,
            }),
          },
        ],
      };
      const request = {
        apiVersion: "ax.io/v1alpha1",
        kind: "Task",
        metadata: { name, atespace: e.atespace },
        spec: {
          ...spec,
          config: {
            abra: {
              version: axRelease.intent_version,
              revision,
              operation: sha256Json(identity),
              configuration: sha256Json(config),
              launch: sha256Json(spec),
              profile_uid: q.profile_uid,
              workspace: capture(workspace),
              ...(gateway && { gateway: capture(gateway) }),
            },
          },
        },
      };
      try {
        await this.call("CreateTask", { task: request });
      } catch (error) {
        try {
          task = await this.get(name);
        } catch {
          throw error;
        }
      }
      task ??= await this.get(name);
    }
    const intent = this.intent(task);
    if (
      intent.operation !== sha256Json(identity) ||
      intent.configuration !== sha256Json(config) ||
      sha256Json(launch(task)) !== intent.launch
    )
      throw identityError("The Task's immutable inputs differ from the original operation");
    if (!task.status.actorUid || !Schema.is(ActorUid)(task.status.actorUid)) {
      this.ready(task);
      throw identityError("AX has not returned the original actor UID");
    }
    const actor = {
      name,
      uid: task.status.actorUid,
      profile_uid: intent.profile_uid,
      ax: {
        installation_uid: e.installation_uid,
        atespace: e.atespace,
        task_uid: task.metadata.uid,
      },
    };
    if (
      retained &&
      (retained.name !== actor.name ||
        retained.uid !== actor.uid ||
        canonicalJSON(retained.ax) !== canonicalJSON(actor.ax))
    )
      throw identityError("The retained Task custody changed");
    return actor;
  }
  async resume(actor: ActorIdentity) {
    const { task, intent } = await this.custody(actor);
    await this.shared("Workspace", intent.workspace);
    if (intent.gateway) await this.shared("Gateway", intent.gateway);
    if (task.status.state !== "TASK_STATE_RUNNING")
      await this.call("ResumeTask", { atespace: this.environment.atespace, name: actor.name });
    const deadline = Date.now() + 90000;
    while (true) {
      const observed = (await this.custody(actor)).task;
      if (this.ready(observed)) return;
      if (Date.now() > deadline)
        throw new CrewError(
          "AX_INITIALIZING",
          "The original Task has not become ready; preserve custody and inspect its Workspace and worker capacity.",
        );
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  async suspend(actor: ActorIdentity) {
    const { task } = await this.custody(actor);
    if (task.status.state !== "TASK_STATE_SUSPENDED")
      await this.call("SuspendTask", { atespace: this.environment.atespace, name: actor.name });
    if ((await this.custody(actor)).task.status.state !== "TASK_STATE_SUSPENDED")
      throw new CrewError(
        "SANDBOX_STOP_UNCONFIRMED",
        "AX did not confirm suspension of the original Task",
      );
  }
  async retire(actor: RetainedActor) {
    try {
      await this.custody(actor);
    } catch (error) {
      if (error instanceof CrewError && error.code === "AX_NOT_FOUND") {
        if (await this.access.actorExists(this.environment, actor.name))
          throw identityError("Task deletion is incomplete");
        return;
      }
      throw error;
    }
    await this.suspend(actor);
    await this.custody(actor);
    await this.call("DeleteTask", { atespace: this.environment.atespace, name: actor.name });
    try {
      await this.get(actor.name);
    } catch (error) {
      if (error instanceof CrewError && error.code === "AX_NOT_FOUND") {
        if (await this.access.actorExists(this.environment, actor.name))
          throw identityError("Task deletion is incomplete");
        return;
      }
      throw error;
    }
    throw new CrewError(
      "AX_OPERATION_UNCERTAIN",
      "Task deletion is not yet confirmed; retain custody and reconcile the original delete.",
    );
  }
  async listActorStates() {
    const tasks = [];
    let pageToken = "";
    const deadline = Date.now() + 6000;
    do {
      const page = Schema.decodeUnknownSync(
        Schema.Struct({
          tasks: Schema.optional(Schema.Array(Task)),
          nextPageToken: Schema.optional(Schema.String),
        }),
      )(
        await this.call(
          "ListTasks",
          { atespace: this.environment.atespace, pageSize: 1000, pageToken },
          Math.max(1, deadline - Date.now()),
        ),
      );
      tasks.push(...(page.tasks ?? []));
      pageToken = page.nextPageToken ?? "";
      if (pageToken && Date.now() >= deadline)
        throw new CrewError(
          "AX_UNAVAILABLE",
          "AX inventory exceeded its bounded observation window; retry observation without changing custody.",
        );
    } while (pageToken);
    return tasks.map((task) => ({
      name: task.metadata.name,
      uid: task.status.actorUid ?? "",
      status: task.status.state.replace(/^TASK_STATE_/, "").toLowerCase(),
    }));
  }
  listWorkerPods() {
    return this.access.workerPods(this.environment);
  }
  client(actor: ActorIdentity): Effect.Effect<OpenCodeClient, CrewError, Scope.Scope> {
    return actorClient(
      "https://127.0.0.1:" + (this.environment.router_port ?? 18444),
      this.environment.atespace + "/" + actor.name,
      () => this.access.credentials(this.environment).identity(),
      nativeProtocolMarker,
      () => this.assertRunning(actor),
      4096,
    );
  }
  withClient<A>(
    actor: ActorIdentity,
    use: (client: OpenCodeClient) => Effect.Effect<A, CrewError>,
  ) {
    return Effect.scoped(
      this.client(actor).pipe(Effect.flatMap(use), Effect.mapError(nativeError)),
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
        this.environment.atespace + "/" + actor.name,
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
}
