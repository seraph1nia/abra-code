import type { OperatorPresence } from "./operator-presence.ts";
import type { WorkerReplyCommands } from "./worker-report-ports.ts";
import type { ReviewCommands } from "./review-commands.ts";
import type { ObligationCommands } from "./obligation-commands.ts";
import type { ReportCommands } from "../reporting/commands.ts";
export type { ReviewCommands, ObligationCommands, ReportCommands };
import type { Effect } from "effect";
import type { CrewError, Execution, WorkerModel } from "../domain.ts";
import type { FormId, IssueId, SessionId, ToolName } from "@abracode/contracts/identities";
import type { BindingRead, BindingSelection } from "@abracode/contracts/web/bindings";
import type { Scope } from "../work/scope.ts";
import type { WorkInput } from "../work/intake.ts";
import type { BatchInput, BatchResultSchema } from "../work/batch.ts";
import type { CampaignInput, CampaignIntakeResult } from "../work/campaign.ts";
import type { Issue } from "../work/model.ts";
import type { Queries } from "./queries.ts";
import type { PRFeedback } from "./pr/supervision.ts";

import type { AttentionService } from "./attention.ts";

import type { Messages } from "./messaging/messages.ts";
import type { WorkerContexts } from "./worker-context.ts";
import type { WorkerSessions } from "./sessions.ts";

import type { LeadActions as Leads } from "./leads/actions.ts";

/** Public ports name domain responsibilities. Composition supplies implementations;
 * callers never traverse advancement's private dependency graph. */
type Result<A> = Effect.Effect<A, CrewError>;
export type ReadyWork = Effect.Success<ReturnType<Queries["ready"]>>[number];
export interface AdmissionCommands {
  checkCampaign: import("./campaign-checks.ts").CampaignChecks["command"];
  createCampaign(
    input: CampaignInput,
    supervisor: SessionId,
  ): Result<typeof CampaignIntakeResult.Type>;
  createWork(
    input: WorkInput,
    supervisor: SessionId,
  ): Result<{ issue: Issue; readiness: ReadyWork | undefined }>;
  createWorkBatch(
    input: BatchInput,
    supervisor: SessionId,
  ): Result<
    Omit<typeof BatchResultSchema.Type, "tasks"> & {
      tasks: Array<{ client_key: string; issue: Issue; readiness: ReadyWork | undefined }>;
    }
  >;
}
export interface ExecutionCommands {
  start(id: IssueId, supervisor?: SessionId): Result<Execution>;
  advance(id: IssueId): Result<Execution>;
  reserveCheckpointResponse: import("./authorization.ts").Authorizations["reserveResponse"];
  approve(
    id: IssueId,
    kind: "plan" | "merge",
    supervisor: SessionId,
  ): Result<Execution | { execution: Execution; approval_required: boolean; form_id: FormId }>;
  reviseScope(id: IssueId, scope: Scope): Result<Execution>;
  reconcile(id?: IssueId): Result<Execution[]>;
  recordSupervisor(session: SessionId): Result<void>;
  recordWorkerTools(session: SessionId, model: WorkerModel, names: ToolName[]): Result<void>;
  recordWorkerFailure: WorkerSessions["recordFailure"];
  control(
    id: IssueId,
    action:
      | "pause"
      | "interrupt"
      | "resume"
      | "retry"
      | "steer"
      | "advance"
      | "replan"
      | "recover_planning",
    text?: string,
    request?: { id: import("@abracode/contracts/identities").RequestId; sender: SessionId },
  ): Result<Execution>;
  workMessage(
    input: typeof import("@abracode/contracts/workflow/message-contracts").MessageSendSchema.Type,
    sender: SessionId,
  ): Result<
    typeof import("@abracode/contracts/workflow/message-contracts").MessageIntentSchema.Type
  >;
  readonly close: Effect.Effect<void>;
}
export interface PublicationCommands {
  finish(id: IssueId): Result<Execution>;
}
export interface VerificationCommands extends Pick<
  PRFeedback,
  "correct" | "prAction" | "feedbackDisposition" | "reviewerSuggestions" | "findings"
> {}
export interface AttentionCommands extends Pick<
  AttentionService,
  "guard" | "observe" | "disposition" | "scan"
> {}
export interface CommunicationCommands
  extends WorkerReplyCommands, Pick<Messages, "refuseResolvedReminder"> {}
export interface ContextCommands extends Pick<WorkerContexts, "request"> {}
export interface LeadCommands extends Pick<
  Leads,
  "principal" | "control" | "action" | "scan" | "prompt"
> {}
export interface ControllerServices {
  readonly presence?: OperatorPresence;
  readonly campaigns?: import("./campaign-checks.ts").CampaignChecks;
  readonly answerSelection: (
    session: import("@abracode/contracts/identities").SessionId,
    request: import("@abracode/contracts/identities").WebSubmissionId,
    issue: import("@abracode/contracts/identities").IssueId,
    answer: string,
  ) => ReturnType<typeof import("./messaging/selected-requests.ts").answerSelection>;
  readonly memory: import("../memory/service.ts").AgentMemory;
  readonly thoughts: import("../work/thoughts.ts").PersonalThoughts;
  readonly inbox: import("../work/github-inbox.ts").GithubInbox;
  readonly queries: Queries;
  readonly admission: AdmissionCommands;
  readonly execution: ExecutionCommands;
  readonly publication: PublicationCommands;
  readonly verification: VerificationCommands;
  readonly reports: ReportCommands;
  readonly reviews: ReviewCommands;
  readonly attention: AttentionCommands;
  readonly obligations: ObligationCommands;
  readonly communication: CommunicationCommands;
  readonly contexts: ContextCommands;
  readonly leads: LeadCommands;
  readonly readBinding?: (selection: BindingSelection) => Result<BindingRead>;
}
