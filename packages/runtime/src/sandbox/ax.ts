import { TaskOperations, type AxOperation, type AxOperationOptions } from "@abracode/ax/tasks";
import type { Socket } from "node:net";
import type { PreviewTunnel } from "./preview-gateway.ts";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Schema, Effect, type Scope } from "effect";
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
import type { AxClient } from "@abracode/ax";
import { taskLaunch, taskValue, sharedValue } from "@abracode/ax/values";
import { AxIntent, axLaunchContract, buildAxLaunch, type AxWorkload } from "./ax-launch.ts";

import {
  AxResource as Resource,
  AxShared as Shared,
  AxQualification as Qualification,
  captureAx,
  publicAxProviders,
} from "./ax-contract.ts";
type TaskValue = ReturnType<typeof taskValue>;
const identityError = (detail: string) =>
  new CrewError(
    "SANDBOX_IDENTITY",
    detail + ". Preserve the captured AX Task and reconcile ownership.",
  );
const capture = (resource: typeof Resource.Type) => captureAx(resource, sha256Json);
const launch = (task: TaskValue) => taskLaunch(task.spec);

/** AX is the sole resource owner. This module owns only Abra's custody checks and native transport. */
export class Ax {
  readonly environment: typeof AxEnvironment.Type;
  readonly access: SandboxAccess;
  private readonly ownsAccess: boolean;
  readonly operations: TaskOperations;
  constructor(
    environment: typeof AxEnvironment.Type,
    access?: SandboxAccess,
    private readonly api?: AxClient,
  ) {
    this.environment = Schema.decodeSync(AxEnvironment, {
      onExcessProperty: "error",
      reportInput: false,
    })(environment);
    this.access = access ?? new SandboxAccess();
    this.ownsAccess = !access;
    this.operations = new TaskOperations(
      this.environment,
      async () => {
        await this.access.axReady(this.environment);
        return this.api ?? this.access.axApi(this.environment).client;
      },
      this.access.clock,
    );
  }
  close() {
    if (this.ownsAccess) this.access.close();
  }
  private async resource(kind: "Workspace" | "Gateway", name: string, budget: AxOperation) {
    const request = { atespace: this.environment.atespace, name };
    const value = sharedValue(
      kind === "Workspace"
        ? await budget.call("getWorkspace", (api, options) => api.getWorkspace(request, options))
        : await budget.call("getGateway", (api, options) => api.getGateway(request, options)),
    );
    if (value.metadata.name !== name || value.metadata.atespace !== this.environment.atespace)
      throw identityError("AX returned another resource");
    return value;
  }
  get(name: string, timeout = 90000) {
    return this.operations.within((operation) => operation.get(name), { timeout });
  }
  private intent(task: TaskValue) {
    try {
      return Schema.decodeUnknownSync(Schema.Struct({ abra: AxIntent }))(task.spec.config).abra;
    } catch {
      throw identityError(
        "The Task has no supported AX launch receipt (intent v3 required). Preserve old intent v2 evidence, explicitly clean selected owned work and create fresh work",
      );
    }
  }
  private async custody(actor: RetainedActor, budget: AxOperation) {
    const e = this.environment;
    if (actor.ax.installation_uid !== e.installation_uid || actor.ax.atespace !== e.atespace)
      throw identityError("The captured AX installation differs");
    const task = await budget.get(actor.name);
    if (task.metadata.uid !== actor.ax.task_uid || task.status.actorUid !== actor.uid)
      throw identityError("The AX Task or actor incarnation changed");
    const intent = this.intent(task);
    if (sha256Json(launch(task)) !== intent.launch || actor.profile_uid !== intent.profile_uid)
      throw identityError("The captured Task launch configuration changed");
    return { task, intent };
  }
  private async shared(
    kind: "Workspace" | "Gateway",
    captured: typeof Shared.Type,
    budget: AxOperation,
  ) {
    const value = await this.resource(kind, captured.name, budget);
    if (value.metadata.uid !== captured.uid || sha256Json(value.spec) !== captured.spec_hash)
      throw identityError("The versioned AX " + kind + " changed");
  }
  assertRunning(actor: ActorIdentity, options?: AxOperationOptions) {
    return this.operations.within((budget) => budget.assertRunning(actor), options);
  }
  private async readQualification(workspaceUid: string) {
    const e = this.environment;
    try {
      return Schema.decodeUnknownSync(Qualification)(
        JSON.parse(
          await readFile(join(e.state_directory, "ax/native", workspaceUid + ".json"), "utf8"),
        ),
      );
    } catch (error) {
      if (
        (error as NodeJS.ErrnoException).code &&
        (error as NodeJS.ErrnoException).code !== "ENOENT"
      )
        throw new CrewError(
          "AX_QUALIFICATION_UNAVAILABLE",
          "Cannot read the qualification record. Check access and retry.",
        );
      throw new CrewError(
        "AX_PROFILE_UNQUALIFIED",
        "Run fresh AX qualification v4 for this installation and versioned Workspace before admitting work. Preserve historical qualification v3 bytes; they cannot authorize execution.",
      );
    }
  }
  private async qualifiedEndpoints(workspaceUid: string, budget: AxOperation) {
    const q = await this.readQualification(workspaceUid);
    budget.remaining();
    const inputs = await this.access.qualificationInputs(this.environment);
    const routing = (value: typeof q.inputs) => ({
      principal: value.principal,
      endpoints: value.endpoints,
      declarations: value.declarations.filter((d) =>
        [
          "endpoint-service",
          "endpoint-deployment",
          "endpoint-code",
          "isolation",
          "controller-role",
          "ax-role",
          "observation-role",
        ].includes(d.key),
      ),
    });
    if (
      q.installation_uid !== this.environment.installation_uid ||
      q.atespace !== this.environment.atespace ||
      canonicalJSON(routing(q.inputs)) !== canonicalJSON(routing(inputs))
    )
      throw new CrewError(
        "AX_PROFILE_UNQUALIFIED",
        "Qualify the enrolled endpoints before attaching or resuming managed work. Preserve the original Task and assignment.",
      );
  }
  assertQualifiedEndpoints(actor: RetainedActor, options?: AxOperationOptions) {
    return this.operations.within(async (budget) => {
      const { intent } = await this.custody(actor, budget);
      await this.qualifiedEndpoints(intent.workspace.uid, budget);
      budget.remaining();
    }, options);
  }
  qualification(workload: AxWorkload = "writer") {
    return this.operations.within((operation) => this.qualify(operation, workload));
  }
  private async qualify(
    budget: AxOperation,
    workload: AxWorkload,
    workspace?: typeof Resource.Type,
  ) {
    const e = this.environment;
    workspace ??= await this.resource("Workspace", e.workspace, budget);
    const q = await this.readQualification(workspace.metadata.uid);
    const gateway = await this.resource("Gateway", e.gateway, budget);
    const verification = e.verification_gateway
      ? await this.resource("Gateway", e.verification_gateway, budget)
      : null;
    budget.remaining();
    const inputs = await this.access.qualificationInputs(e);
    if (
      q.launch_contract !== axLaunchContract ||
      q.installation_uid !== e.installation_uid ||
      q.atespace !== e.atespace ||
      canonicalJSON(q.workspace) !== canonicalJSON(capture(workspace)) ||
      canonicalJSON(q.gateway) !== canonicalJSON(capture(gateway)) ||
      canonicalJSON(q.verification_gateway) !==
        canonicalJSON(verification && capture(verification)) ||
      canonicalJSON(q.inputs) !== canonicalJSON(inputs) ||
      !inputs.declarations.some((d) => d.key === "profile" && d.uid === q.profile_uid) ||
      !q.workloads[workload]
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
    return this.operations.within(async (operation) => ({
      workspace: await this.resource("Workspace", e.workspace, operation),
      gateway: await this.resource("Gateway", e.gateway, operation),
      verification_gateway: e.verification_gateway
        ? await this.resource("Gateway", e.verification_gateway, operation)
        : null,
    }));
  }
  provision(
    identity: ProvisionIdentity,
    config: WorkerConfiguration,
    workload: AxWorkload = "writer",
    retained?: RetainedActor,
    options?: AxOperationOptions,
  ) {
    return this.acquire("create-or-observe", identity, config, workload, retained, options);
  }
  observeProvision(
    identity: ProvisionIdentity,
    config: WorkerConfiguration,
    workload: AxWorkload = "writer",
    retained?: RetainedActor,
    options?: AxOperationOptions,
  ) {
    return this.acquire("observe-only", identity, config, workload, retained, options);
  }
  private acquire(
    mode: "create-or-observe" | "observe-only",
    identity: ProvisionIdentity,
    config: WorkerConfiguration,
    workload: AxWorkload,
    retained: RetainedActor | undefined,
    options: AxOperationOptions | undefined,
  ) {
    return this.operations.within(async (budget) => {
      const e = this.environment,
        name = actorName(identity);
      let task: TaskValue | undefined;
      try {
        task = await budget.get(name);
      } catch (error) {
        if (!(error instanceof CrewError) || error.code !== "AX_NOT_FOUND") throw error;
      }
      const existing = task !== undefined;
      if (!task) {
        if (retained) throw identityError("The retained AX Task is missing");
        budget.remaining();
        if (await this.access.actorExists(e, name))
          throw identityError("An actor exists without its original AX Task receipt");
        if (mode === "observe-only")
          throw new CrewError("AX_NOT_FOUND", "No original AX Task was observed");
        const workspace = await this.resource("Workspace", e.workspace, budget);
        const q = await this.qualify(budget, workload, workspace);
        const gatewayName = workload === "commands" ? e.verification_gateway : e.gateway;
        const gateway = gatewayName
          ? await this.resource("Gateway", gatewayName, budget)
          : undefined;
        const request = {
          apiVersion: "ax.io/v1alpha1",
          kind: "Task",
          metadata: { name, atespace: e.atespace },
          spec: buildAxLaunch({
            workload,
            configuration: config,
            operation: sha256Json(identity),
            profile_uid: q.profile_uid,
            workspace,
            gateway,
            providers: q.providers,
          }),
        };
        try {
          await budget.call("createTask", (api, options) =>
            api.createTask({ task: request }, options),
          );
        } catch (error) {
          try {
            task = await budget.get(name);
          } catch {
            throw error;
          }
        }
        task ??= await budget.get(name);
      }
      const intent = this.intent(task);
      if (
        intent.workload !== workload ||
        intent.operation !== sha256Json(identity) ||
        intent.configuration !== sha256Json(config) ||
        sha256Json(launch(task)) !== intent.launch
      )
        throw identityError("The Task's immutable inputs differ from the original operation");
      if (!task.status.actorUid || !Schema.is(ActorUid)(task.status.actorUid)) {
        budget.checkReadiness(task);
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
      if (existing) await this.qualifiedEndpoints(intent.workspace.uid, budget);
      budget.remaining();
      return actor;
    }, options);
  }
  resume(actor: ActorIdentity, options?: AxOperationOptions) {
    return this.operations.within(async (budget) => {
      const { intent } = await this.custody(actor, budget);
      await this.shared("Workspace", intent.workspace, budget);
      if (intent.gateway) await this.shared("Gateway", intent.gateway, budget);
      await budget.resume(actor);
    }, options);
  }
  suspend(actor: ActorIdentity, options?: AxOperationOptions) {
    return this.operations.within((budget) => budget.suspend(actor), options);
  }
  retire(actor: RetainedActor, options?: AxOperationOptions) {
    return this.operations.within(async (budget) => {
      await budget.retire(actor);
      budget.remaining();
      if (await this.access.actorExists(this.environment, actor.name))
        throw identityError("Task deletion is incomplete");
      budget.remaining();
    }, options);
  }
  listActorStates(options?: AxOperationOptions) {
    return this.operations.within((budget) => budget.listActorStates(), {
      timeout: 6000,
      ...options,
    });
  }
  listWorkerPods() {
    return this.access.workerPods(this.environment);
  }
  client(actor: ActorIdentity): Effect.Effect<OpenCodeClient, CrewError, Scope.Scope> {
    return Effect.gen({ self: this }, function* () {
      yield* Effect.tryPromise({
        try: () => this.access.axReady(this.environment),
        catch: nativeError,
      });
      const endpoint = this.access.endpoints(this.environment).router;
      return yield* actorClient(
        endpoint.url,
        this.environment.atespace + "/" + actor.name,
        async () => ({
          ...(await this.access.credentials(this.environment).identity()),
          servername: endpoint.servername,
        }),
        nativeProtocolMarker,
        () => this.assertRunning(actor),
        4096,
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
  async previewTunnel(
    actor: ActorIdentity,
    port: number,
    signal: AbortSignal,
  ): Promise<PreviewTunnel> {
    await this.access.axReady(this.environment);
    const endpoint = this.access.endpoints(this.environment).router;
    const router = actorRouter(endpoint.url, async () => ({
      ...(await this.access.credentials(this.environment).identity()),
      servername: endpoint.servername,
    }));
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
