import type { Effect } from "effect";
import type { IssueId, SessionId, RelativePath } from "@abracode/contracts/identities";
import type { DiffScope, WorkDiff } from "@abracode/contracts/visibility/document-contracts";
import type { PreviewStatus } from "@abracode/contracts/web/preview";
import type {
  WorkerHistoryPageSchema,
  WorkerHistoryQuery,
} from "@abracode/contracts/web/worker-history";
import type { CrewError, Execution, ManagedExecution, Project } from "../domain.ts";

/** Observation grants no actor lifecycle or native prompt capability. */
export interface SandboxObservation {
  inventory(
    projects: readonly Pick<Project, "id" | "coding_execution">[],
    executions: readonly ManagedExecution[],
  ): Effect.Effect<import("@abracode/contracts/web/worker-inventory").WorkerInventory, CrewError>;
  diff(
    e: Execution,
    scope: DiffScope,
    file?: RelativePath,
    filesOnly?: boolean,
    session?: SessionId,
  ): Effect.Effect<WorkDiff, CrewError>;
  history(
    query: typeof WorkerHistoryQuery.Type,
  ): Effect.Effect<typeof WorkerHistoryPageSchema.Type | undefined, CrewError>;
  retainedSession(e: Execution, session: SessionId): Effect.Effect<boolean, CrewError>;
  preview(issue: IssueId): Effect.Effect<typeof PreviewStatus.Type, CrewError>;
}
