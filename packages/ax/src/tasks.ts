import { CrewError } from "@abracode/contracts/errors";
import { Clock, Data, Duration, Effect, Metric } from "effect";
import { setTimeout as delay } from "node:timers/promises";
import { Code, ConnectError, type CallOptions } from "@connectrpc/connect";
import { TaskState } from "./protocol/generated/pkg/apis/v1alpha1/task_pb.ts";
import type { AxClient } from "./client.ts";
import { taskValue } from "./values.ts";
import type { ActorUid, AxInstallationUid, AxTaskUid } from "@abracode/contracts/identities";

export type ActorIdentity = {
  readonly name: string;
  readonly uid: ActorUid;
  readonly ax: {
    readonly installation_uid: AxInstallationUid;
    readonly atespace: string;
    readonly task_uid: AxTaskUid;
  };
};
type RetainedActor = ActorIdentity;
type TaskValue = ReturnType<typeof taskValue>;
const identityError = (detail: string) =>
  new CrewError(
    "SANDBOX_IDENTITY",
    detail + ". Preserve the captured AX Task and reconcile ownership.",
  );

export interface AxOperationOptions {
  readonly timeout?: number;
  readonly signal?: AbortSignal;
}
export interface AxOperation {
  readonly signal: AbortSignal;
  readonly remaining: () => number;
}
const uncertain = () =>
  new CrewError(
    "AX_OPERATION_UNCERTAIN",
    "AX did not confirm the original operation. Inspect its captured Task before retrying; no replacement was allocated.",
  );
export class AxBoundaryDefect extends Data.TaggedError("AxBoundaryDefect")<{
  readonly cause: unknown;
}> {}
export const axOperationDuration = Metric.histogram("abracode.ax.operation.duration_ms", {
  boundaries: [10, 100, 1000, 5000, 30000, 90000],
});

export class TaskOperations {
  constructor(
    readonly environment: {
      readonly installation_uid: AxInstallationUid;
      readonly atespace: string;
    },
    private readonly readClient: () => Promise<AxClient>,
    private readonly clock?: Clock.Clock,
  ) {}
  /** Promise boundary for native callers; nested work shares one interruptible budget. */
  within<A>(
    use: (operation: AxOperation) => Promise<A>,
    options: AxOperationOptions = {},
  ): Promise<A> {
    const timeout = options.timeout ?? 90_000;
    const effect = Effect.gen(function* () {
      const clock = yield* Clock.Clock;
      const start = clock.monotonicTimeNanosUnsafe();
      return yield* Effect.tryPromise({
        try: (signal) =>
          use({
            signal,
            remaining: () => {
              signal.throwIfAborted();
              const remaining =
                timeout - Number(clock.monotonicTimeNanosUnsafe() - start) / 1_000_000;
              if (remaining <= 0) throw uncertain();
              return remaining;
            },
          }),
        catch: (error) =>
          error instanceof CrewError ? error : new AxBoundaryDefect({ cause: error }),
      }).pipe(Effect.catchTag("AxBoundaryDefect", (error) => Effect.die(error)));
    }).pipe(
      Effect.timeoutOrElse({
        duration: Duration.millis(timeout),
        orElse: () => Effect.fail(uncertain()),
      }),
      Effect.withSpan("Ax.operation"),
      Effect.trackDuration(axOperationDuration, Duration.toMillis),
    );
    return Effect.runPromise(
      this.clock ? Effect.provideService(effect, Clock.Clock, this.clock) : effect,
      { signal: options.signal },
    );
  }
  async call<T>(
    method: keyof AxClient,
    invoke: (api: AxClient, options: CallOptions) => Promise<T>,
    budget: number | AxOperation = 90000,
  ): Promise<T> {
    if (typeof budget === "number")
      return this.within((operation) => this.call(method, invoke, operation), { timeout: budget });
    for (let attempt = 0; ; attempt++) {
      budget.remaining();
      const client = await this.readClient();
      budget.remaining();
      try {
        const value = await invoke(client, {
          timeoutMs: Math.ceil(budget.remaining()),
          signal: budget.signal,
        });
        budget.remaining();
        return value;
      } catch (cause) {
        budget.remaining();
        if (cause instanceof CrewError) throw cause;
        if (!(cause instanceof ConnectError)) throw cause;
        const error = cause;
        // A stale connection may fail while an endpoint restarts.
        // Re-observe bounded reads only. Never replay a mutating RPC.
        if (
          /^(get|list)/.test(method) &&
          attempt < 2 &&
          budget.remaining() > 500 &&
          [
            Code.Unavailable,
            Code.Canceled,
            Code.Aborted,
            Code.Unknown,
            Code.Internal,
            Code.DeadlineExceeded,
          ].includes(error.code)
        ) {
          await delay(500, undefined, { signal: budget.signal });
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
  async get(name: string, budget: number | AxOperation = 90000): Promise<TaskValue> {
    if (typeof budget === "number")
      return this.within((operation) => this.get(name, operation), { timeout: budget });
    const value = taskValue(
      await this.call(
        "getTask",
        (api, options) => api.getTask({ atespace: this.environment.atespace, name }, options),
        budget,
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

  private async custody(actor: ActorIdentity, budget: AxOperation) {
    if (
      actor.ax.installation_uid !== this.environment.installation_uid ||
      actor.ax.atespace !== this.environment.atespace
    )
      throw identityError("The captured AX installation differs");
    const task = await this.get(actor.name, budget);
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
  async assertRunning(actor: ActorIdentity, budget?: AxOperation): Promise<void> {
    if (!budget) return this.within((operation) => this.assertRunning(actor, operation));
    const { task } = await this.custody(actor, budget);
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
  async resume(actor: ActorIdentity, budget?: AxOperation): Promise<void> {
    if (!budget) return this.within((operation) => this.resume(actor, operation));
    const { task } = await this.custody(actor, budget);
    if (task.status.state !== TaskState.RUNNING)
      await this.call(
        "resumeTask",
        (api, options) =>
          api.resumeTask({ atespace: this.environment.atespace, name: actor.name }, options),
        budget,
      );
    while (true) {
      const observed = (await this.custody(actor, budget)).task;
      if (this.checkReadiness(observed)) return;
      await delay(200, undefined, { signal: budget.signal });
    }
  }
  async suspend(actor: ActorIdentity, budget?: AxOperation): Promise<void> {
    if (!budget) return this.within((operation) => this.suspend(actor, operation));
    const { task } = await this.custody(actor, budget);
    if (task.status.state !== TaskState.SUSPENDED)
      await this.call(
        "suspendTask",
        (api, options) =>
          api.suspendTask({ atespace: this.environment.atespace, name: actor.name }, options),
        budget,
      );
    if ((await this.custody(actor, budget)).task.status.state !== TaskState.SUSPENDED)
      throw new CrewError(
        "SANDBOX_STOP_UNCONFIRMED",
        "AX did not confirm suspension of the original Task",
      );
  }
  async retire(actor: RetainedActor, budget?: AxOperation): Promise<void> {
    if (!budget) return this.within((operation) => this.retire(actor, operation));
    try {
      await this.custody(actor, budget);
    } catch (error) {
      if (error instanceof CrewError && error.code === "AX_NOT_FOUND") {
        return;
      }
      throw error;
    }
    await this.suspend(actor, budget);
    await this.custody(actor, budget);
    await this.call(
      "deleteTask",
      (api, options) =>
        api.deleteTask({ atespace: this.environment.atespace, name: actor.name }, options),
      budget,
    );
    try {
      await this.get(actor.name, budget);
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
  async listActorStates(
    budget?: AxOperation,
  ): Promise<{ name: string; uid: string; status: string }[]> {
    if (!budget)
      return this.within((operation) => this.listActorStates(operation), { timeout: 6000 });
    const tasks = [];
    let pageToken = "";
    do {
      const page = await this.call(
        "listTasks",
        (api, options) =>
          api.listTasks(
            { atespace: this.environment.atespace, pageSize: 1000, pageToken },
            options,
          ),
        budget,
      );
      tasks.push(...page.tasks.map(taskValue));
      pageToken = page.nextPageToken;
    } while (pageToken);
    return tasks.map((task) => ({
      name: task.metadata.name,
      uid: task.status.actorUid ?? "",
      status: (TaskState[task.status.state] ?? "UNSPECIFIED").toLowerCase(),
    }));
  }
}
