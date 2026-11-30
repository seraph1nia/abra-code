import type { Effect } from "effect";
import type { PreparedAgent } from "@abracode/agents";
import type { RelativePath, SessionId } from "@abracode/contracts/identities";
import type { ReviewInventory, ReviewRules } from "@abracode/contracts/workflow/worker-channel";
import type { CrewError, Execution, SetupExecution } from "../domain.ts";

/** Coding workflow capabilities. No native clients, infrastructure or retained-route mutation leaks here. */
export interface CodingExecution {
  reconcileVerification(e: Execution): Effect.Effect<Execution, CrewError>;
  verify(e: Execution): Effect.Effect<Execution, CrewError>;
  initializeProject(e: SetupExecution): Effect.Effect<SetupExecution, CrewError>;
  prepare(e: Execution, agent: PreparedAgent): Effect.Effect<Execution, CrewError>;
  adopt(e: Execution): Effect.Effect<Execution, CrewError>;
  finishRole(e: Execution, session: SessionId): Effect.Effect<void, CrewError>;
  assertClean(e: Execution): Effect.Effect<void, CrewError>;
  reviewGuidance(
    e: Execution,
    paths?: readonly RelativePath[],
  ): Effect.Effect<typeof ReviewInventory.Type | typeof ReviewRules.Type, CrewError>;
  resume(e: Execution, session: SessionId): Effect.Effect<void, CrewError>;
  stop(
    e: Execution,
    session: SessionId,
    reason: "paused" | "interrupted",
  ): Effect.Effect<void, CrewError>;
  retire(e: Execution): Effect.Effect<void, CrewError>;
}
