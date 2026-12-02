import { CrewError } from "@abracode/contracts/errors";
import { Code, ConnectError, type CallOptions } from "@connectrpc/connect";
import { TaskState } from "./protocol/generated/pkg/apis/v1alpha1/task_pb.ts";
import type { AxClient } from "./client.ts";
import { taskValue } from "./values.ts";

export type ActorIdentity = {
  readonly name: string;
  readonly uid: string;
  readonly ax: {
    readonly installation_uid: string;
    readonly atespace: string;
    readonly task_uid: string;
  };
};
type RetainedActor = ActorIdentity;
type TaskValue = ReturnType<typeof taskValue>;
const identityError = (detail: string) =>
  new CrewError(
    "SANDBOX_IDENTITY",
    detail + ". Preserve the captured AX Task and reconcile ownership.",
  );

export class TaskOperations {
  constructor(
    readonly environment: { readonly installation_uid: string; readonly atespace: string },
    private readonly readClient: () => Promise<AxClient>,
  ) {}
  async call<T>(
    method: keyof AxClient,
    invoke: (api: AxClient, options: CallOptions) => Promise<T>,
    timeout = 90000,
  ): Promise<T> {
    const deadline = Date.now() + timeout;
    for (let attempt = 0; ; attempt++) {
      const client = await this.readClient();
      try {
        return await invoke(client, {
          timeoutMs: Math.max(1, deadline - Date.now()),
        });
      } catch (cause) {
        const error = ConnectError.from(cause);
        // A stale connection may fail while an endpoint restarts.
        // Re-observe bounded reads only. Never replay a mutating RPC.
        if (
          /^(get|list)/.test(method) &&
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
  async get(name: string, timeout = 90000) {
    const value = taskValue(
      await this.call(
        "getTask",
        (api, options) => api.getTask({ atespace: this.environment.atespace, name }, options),
        timeout,
      ),
    );
    if (
      value.metadata.name !== name ||
      value.metadata.atespace !== this.environment.atespace ||
      (value.status.actor && value.status.actor !== name)
    )
      throw identityError("AX returned another Task or actor");
    return value;
  }

  private async custody(actor: ActorIdentity) {
    if (
      actor.ax.installation_uid !== this.environment.installation_uid ||
      actor.ax.atespace !== this.environment.atespace
    )
      throw identityError("The captured AX installation differs");
    const task = await this.get(actor.name);
    if (task.metadata.uid !== actor.ax.task_uid || task.status.actorUid !== actor.uid)
      throw identityError("The AX Task or actor incarnation changed");
    return { task };
  }
  checkReadiness(task: TaskValue) {
    if (task.status.state === TaskState.QUEUED)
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
      task.status.state === TaskState.RUNNING &&
      task.status.conditions?.some((c) => c.type === "Ready" && c.status === "True")
    );
  }
  async assertRunning(actor: ActorIdentity) {
    const { task } = await this.custody(actor);
    if (task.status.state === TaskState.SUSPENDED)
      throw new CrewError(
        "AX_TASK_SUSPENDED",
        "The original AX Task is stopped (suspended). Resume its retained assignment explicitly; no input was admitted.",
      );
    if (task.status.state !== TaskState.RUNNING)
      throw new CrewError(
        "SANDBOX_STOPPED",
        "The original AX Task is stopped; explicit resume is required.",
      );
    if (!this.checkReadiness(task))
      throw new CrewError(
        "AX_INITIALIZING",
        "AX has not confirmed Workspace and runner readiness. Preserve the reservation and inspect the original Task.",
      );
  }
  async resume(actor: ActorIdentity) {
    const { task } = await this.custody(actor);
    if (task.status.state !== TaskState.RUNNING)
      await this.call("resumeTask", (api, options) =>
        api.resumeTask({ atespace: this.environment.atespace, name: actor.name }, options),
      );
    const deadline = Date.now() + 90000;
    while (true) {
      const observed = (await this.custody(actor)).task;
      if (this.checkReadiness(observed)) return;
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
    if (task.status.state !== TaskState.SUSPENDED)
      await this.call("suspendTask", (api, options) =>
        api.suspendTask({ atespace: this.environment.atespace, name: actor.name }, options),
      );
    if ((await this.custody(actor)).task.status.state !== TaskState.SUSPENDED)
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
        return;
      }
      throw error;
    }
    await this.suspend(actor);
    await this.custody(actor);
    await this.call("deleteTask", (api, options) =>
      api.deleteTask({ atespace: this.environment.atespace, name: actor.name }, options),
    );
    try {
      await this.get(actor.name);
    } catch (error) {
      if (error instanceof CrewError && error.code === "AX_NOT_FOUND") {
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
      const page = await this.call(
        "listTasks",
        (api, options) =>
          api.listTasks(
            { atespace: this.environment.atespace, pageSize: 1000, pageToken },
            options,
          ),
        Math.max(1, deadline - Date.now()),
      );
      tasks.push(...page.tasks.map(taskValue));
      pageToken = page.nextPageToken;
      if (pageToken && Date.now() >= deadline)
        throw new CrewError(
          "AX_UNAVAILABLE",
          "AX inventory exceeded its bounded observation window; retry observation without changing custody.",
        );
    } while (pageToken);
    return tasks.map((task) => ({
      name: task.metadata.name,
      uid: task.status.actorUid ?? "",
      status: (TaskState[task.status.state] ?? "UNSPECIFIED").toLowerCase(),
    }));
  }
}
