import type { Effect } from "effect";
import type { IssueId, ObligationKey, SessionId } from "@abracode/contracts/identities";
import type {
  CaptureInput,
  WorkerReference,
  EvidenceReceipt,
} from "@abracode/contracts/web/worker-evidence";
import type { CrewError, Execution } from "../domain.ts";
import type { Delivery } from "../sandbox/report-receipts.ts";
import type {
  QuestionInputSchema,
  WaitInputSchema,
  Decision,
  DeclaredWait,
} from "./obligation-contracts.ts";

type Result<A> = Effect.Effect<A, CrewError>;
export interface ObligationCommands {
  question(
    session: SessionId,
    input: typeof QuestionInputSchema.Type,
    delivery?: Delivery,
  ): Result<Decision>;
  progress(
    session: SessionId,
    generation: number,
    summary: string,
    capture?: CaptureInput,
    references?: readonly WorkerReference[],
    delivery?: Delivery,
    bytes?: Buffer,
  ): Result<NonNullable<Execution["progress"]> & { capture?: EvidenceReceipt }>;
  wait(
    session: SessionId,
    input: typeof WaitInputSchema.Type,
    delivery?: Delivery,
  ): Result<DeclaredWait>;
  supersedeWait(
    id: IssueId,
    key: ObligationKey,
    generation: number,
    evidence: string,
  ): Result<Execution>;
  resolve(
    id: IssueId,
    key: ObligationKey,
    generation: number,
    session: SessionId,
    action: "answer" | "collect" | "cancel" | "supersede" | "reconsider",
    answer?: string,
  ): Result<Decision>;
}
