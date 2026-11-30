import type { ResearchCommands } from "../reporting/commands.ts";
import type { Effect } from "effect";
import type { Execution, CrewError } from "../domain.ts";
import type { IssueId, SessionId } from "@abracode/contracts/identities";
import type { EvidenceQuery, EvidenceDataSchema } from "@abracode/contracts/web/worker-evidence";
import type { WorkerContext } from "./worker-context-contracts.ts";
import type { ObligationCommands } from "./obligation-commands.ts";
import type { ReviewCommands } from "./review-commands.ts";

import type {
  Communication,
  WorkerReplySchema,
} from "@abracode/contracts/workflow/message-contracts";
import type { Delivery } from "../sandbox/report-receipts.ts";

export interface WorkerReplyCommands {
  reply(
    session: SessionId,
    input: typeof WorkerReplySchema.Type,
    delivery?: Delivery,
  ): Effect.Effect<Communication, CrewError>;
}

type Result<A> = Effect.Effect<A, CrewError>;
export interface WorkerAssignmentReader {
  assignment(session: SessionId): Result<Execution | undefined>;
}
export interface WorkerEvidenceReader extends WorkerAssignmentReader {
  evidence(query: EvidenceQuery): Result<typeof EvidenceDataSchema.Type>;
}
export interface WorkerProgressPort {
  readonly obligations: Pick<ObligationCommands, "progress">;
  readonly queries: WorkerEvidenceReader;
}
/** Dispatch knows commands and provenance, never execution orchestration or storage. */
export interface WorkerReportPort extends WorkerProgressPort {
  readonly queries: WorkerEvidenceReader & {
    get(issue: IssueId): Result<Execution>;
    capturedWorkerPrompt(execution: Execution): Result<WorkerContext>;
  };
  readonly reports: ResearchCommands;
  readonly reviews: ReviewCommands;
  readonly obligations: Pick<ObligationCommands, "question" | "progress" | "wait">;
  readonly communication: WorkerReplyCommands;
}
