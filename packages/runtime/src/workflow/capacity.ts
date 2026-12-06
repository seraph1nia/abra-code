import { WorkflowError } from "../errors.ts";
import { admissionWait } from "../observability.ts";
import {
  ExecutionId,
  type IssueId,
  type RepositoryId,
  type RequestId,
} from "@abracode/contracts/identities";
import { Clock, Effect } from "effect";
import {
  type Execution,
  type Config,
  type ManagedExecution,
  type Project,
  type ReadinessBlocker,
  type Role,
} from "../domain.ts";
import { removeOwnedField, type ExecutionPatch, type Records } from "../storage/store.ts";
import type { CampaignCommandReservation } from "../storage/contracts.ts";

export const consumesWorker = (e: ManagedExecution) =>
  e.current_phase !== "completed" &&
  (!!e.capacity_reservation || (!!e.active_role && !e.capacity_observed_idle));
// Admission covers claiming/provisioning and reserved native work. A durable
// claim, worktree or approval can outlive every turn without owning a slot.
export const consumesRetained = (e: ManagedExecution) =>
  (!!e.verifier_custody && e.verifier_custody.state !== "retired") ||
  consumesWorker(e) ||
  (!e.capacity_observed_idle &&
    !e.capacity_wait &&
    (e.current_phase === "claiming" || e.current_phase === "provisioning"));

type Owners = ReadonlyMap<ExecutionId, IssueId>;
export type CapacitySummary = {
  commandCheck?: typeof CampaignCommandReservation.Type;
  retained: Owners;
  active: Owners;
  retainedByRepository: ReadonlyMap<RepositoryId, Owners>;
  activeByRepository: ReadonlyMap<RepositoryId, Owners>;
  byRole: ReadonlyMap<Role, Owners>;
};

export function summarizeCapacity(
  executions: readonly ManagedExecution[],
  commandCheck?: typeof CampaignCommandReservation.Type,
): CapacitySummary {
  const retained = new Map<ExecutionId, IssueId>();
  const active = new Map<ExecutionId, IssueId>();
  const retainedByRepository = new Map<RepositoryId, Map<ExecutionId, IssueId>>();
  const activeByRepository = new Map<RepositoryId, Map<ExecutionId, IssueId>>();
  const byRole = new Map<Role, Map<ExecutionId, IssueId>>();
  function add<K>(groups: Map<K, Map<ExecutionId, IssueId>>, key: K, execution: ManagedExecution) {
    const owners = groups.get(key) ?? new Map<ExecutionId, IssueId>();
    owners.set(execution.execution_id, execution.issue_id);
    groups.set(key, owners);
  }
  for (const execution of executions) {
    if (!consumesRetained(execution)) continue;
    retained.set(execution.execution_id, execution.issue_id);
    add(retainedByRepository, execution.repository_id, execution);
    if (!consumesWorker(execution)) continue;
    active.set(execution.execution_id, execution.issue_id);
    add(activeByRepository, execution.repository_id, execution);
    const role = execution.capacity_reservation?.role ?? execution.active_role;
    if (role) add(byRole, role, execution);
  }
  return { retained, active, retainedByRepository, activeByRepository, byRole, commandCheck };
}

export function capacitySummaryBlockers(
  config: Config,
  project: Project,
  summary: CapacitySummary,
  role: Role,
  newExecution: boolean,
  own?: ExecutionId,
): ReadinessBlocker[] {
  const blockers: ReadinessBlocker[] = [];
  const add = (
    kind: "active" | "retained" | "role",
    label: string,
    owners: Owners | undefined,
    limit: number,
    extra = 0,
  ) => {
    const count = (owners?.size ?? 0) - (own && owners?.has(own) ? 1 : 0) + extra;
    if (count < limit) return;
    const consuming = [...(owners ?? [])].flatMap(([id, issue]) => (id === own ? [] : [issue]));
    blockers.push({
      code: "capacity",
      capacity_kind: kind,
      consuming,
      message: `${label} capacity reached (${consuming.join(", ")}${extra ? `${consuming.length ? ", " : ""}campaign check ${summary.commandCheck!.operation_id}` : ""})`,
    });
  };
  if (newExecution || (own && !summary.retained.has(own))) {
    add(
      "retained",
      "Global execution slot",
      summary.retained,
      config.max_executions,
      summary.commandCheck ? 1 : 0,
    );
    add(
      "retained",
      "Repository execution slot",
      summary.retainedByRepository.get(project.id),
      project.max_executions,
      summary.commandCheck?.repositories.includes(project.id) ? 1 : 0,
    );
  }
  add("active", "Global active worker", summary.active, config.max_workers);
  add(
    "active",
    "Repository active worker",
    summary.activeByRepository.get(project.id),
    project.max_workers,
  );
  const roleLimit =
    role === "research"
      ? config.research_capacity
      : role === "explore"
        ? config.explore_capacity
        : role === "review"
          ? config.review_capacity
          : config.max_workers;
  add("role", `${role} worker`, summary.byRole.get(role), roleLimit);
  return blockers;
}

export function capacityBlockers(
  config: Config,
  project: Project,
  executions: readonly ManagedExecution[],
  role: Role,
  newExecution: boolean,
  own?: ExecutionId,
  commandCheck?: typeof CampaignCommandReservation.Type,
) {
  return capacitySummaryBlockers(
    config,
    project,
    summarizeCapacity(executions, commandCheck),
    role,
    newExecution,
    own,
  );
}
const unavailable = "Cannot verify capacity while issue or setup execution records are unreadable";
export const unknownCapacity = () => new WorkflowError("CAPACITY_UNKNOWN", unavailable);

/** Native admission reservations are persisted atomically, before resource/session submission. */
export class Capacity {
  constructor(
    private config: Config,
    private records: Records,
  ) {}
  releaseIfPreparing(e: Execution, role: Role) {
    return this.releasePreparation(e, role).pipe(
      Effect.catch((error) =>
        error.code === "STALE_OPERATION"
          ? Effect.void
          : Effect.logWarning("Could not release worker preparation", error),
      ),
    );
  }
  releasePreparation(e: Execution, role: Role) {
    return this.records.coordinateCommit(() =>
      Effect.gen({ self: this }, function* () {
        const current = yield* this.records.execution(e.issue_id);
        const reservation = current?.capacity_reservation;
        if (
          reservation?.status !== "preparing" ||
          reservation.role !== role ||
          reservation.generation !== e.control_generation
        )
          return yield* new WorkflowError(
            "STALE_OPERATION",
            "Preparation reservation was superseded",
          );
        // A retained AX intent may already own a Task after a lost creation reply.
        // Infrastructure readiness or a failed observation cannot prove that custody ended.
        if (current?.configuration_snapshot?.sandbox?.mode === "ax" && current.session_intent)
          return;
        yield* this.records.commitOwned(e, {
          capacity_reservation: removeOwnedField,
          capacity_observed_idle: true,
        });
      }),
    );
  }
  reserve<E extends ManagedExecution>(
    e: E,
    role: Role,
    project: Project,
    newExecution = false,
    request?: RequestId,
  ) {
    return this.records.withActiveIndex(() =>
      Effect.gen({ self: this }, function* () {
        const scan = yield* this.records.capacityRecords();
        const commandCheck = yield* this.records.campaignCommandReservation;
        if (newExecution && scan.diagnostics.length) return yield* unknownCapacity();
        const blockers: ReadinessBlocker[] = scan.diagnostics.length
          ? [{ code: "execution", message: unavailable }]
          : capacityBlockers(
              this.config,
              project,
              [...scan.executions, ...scan.setups],
              role,
              newExecution,
              e.execution_id,
              commandCheck,
            );
        let patch: ExecutionPatch;
        if (blockers.length) {
          yield* admissionWait(role);
          const now = yield* Clock.currentTimeMillis;
          patch = {
            capacity_wait: {
              request_id: request,
              role,
              reasons: blockers.map((b) => b.message),
              consuming: [...new Set(blockers.flatMap((b) => b.consuming ?? []))],
              next_check_at: now + 1000,
            },
          };
        } else {
          patch = {
            capacity_wait: removeOwnedField,
            capacity_observed_idle: false,
            capacity_reservation: {
              role,
              generation: e.control_generation,
              status: "preparing",
              ...(request && { session_id: e[`${role}_session_id`], prompt_id: e.prompt_id }),
            },
          };
        }
        if (newExecution && blockers.length) return { execution: e, admitted: false };
        const saved = newExecution
          ? yield* this.records.create(e, patch)
          : yield* this.records.commitOwned(e, patch);
        return { execution: saved, admitted: blockers.length === 0 };
      }),
    );
  }
}
