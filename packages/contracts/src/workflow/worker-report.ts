import { ReportInputSchema } from "./report-metadata.ts";
import { DiagramVerifyInputSchema } from "../presentation/diagrams.ts";
import { ReviewReportSchema } from "./review-contracts.ts";
import { ChangeName, RelativePath } from "../identities.ts";
import { Agent } from "@opencode/schema/agent";
import { Schema } from "effect";
import { ContentHash, ExecutionId, IssueId, MessageId, SessionId } from "../identities.ts";
import { ActorUid, Count, NonEmpty } from "../primitives.ts";
import {
  CaptureInputSchema,
  EvidenceQuerySchema,
  WorkerReferenceSchema,
} from "../web/worker-evidence.ts";
import { WorkerReplySchema } from "./message-contracts.ts";
import { QuestionInputSchema, WaitInputSchema } from "./obligation-summary.ts";

const progress = Schema.Union([
  Schema.Struct({
    generation: Count,
    summary: NonEmpty.check(Schema.isMaxLength(8192)),
    capture: Schema.optionalKey(CaptureInputSchema),
    references: Schema.optionalKey(
      Schema.Array(WorkerReferenceSchema).check(Schema.isMaxLength(8)),
    ),
  }),
  Schema.Struct({ generation: Count, read_evidence: EvidenceQuerySchema }),
]);

export const workerReports = {
  research_report: {
    input: ReportInputSchema,
    description: "Submit the assigned research report with its scope and cited evidence.",
  },
  mermaid_verify: {
    input: DiagramVerifyInputSchema,
    description: "Validate bounded literal Mermaid diagrams.",
  },
  review_report: {
    input: ReviewReportSchema,
    description: "Submit your independent assessment of the verified candidate.",
  },
  review_changes: {
    input: Schema.Struct({ offset: Schema.optional(Count), file: Schema.optional(RelativePath) }),
    description: "Read a verified diff page. Follow next_offset until complete.",
  },
  worker_question: {
    input: QuestionInputSchema,
    description:
      "Open a durable keyed scope question. Answers never authorize plan, merge or delivery.",
  },
  worker_progress: {
    input: progress,
    description:
      "Report progress, retain chosen evidence, or read an exact retained item from the current assignment.",
  },
  worker_wait: {
    input: WaitInputSchema,
    description:
      "Declare a bounded dependency, decision or controller-owned command wait with its clearing evidence.",
  },
  worker_reply: {
    input: WorkerReplySchema,
    description:
      "Acknowledge or answer a controller request, or submit keyed findings for Abra to route. Findings grant no authority.",
  },
} as const;
export { ActorUid } from "../primitives.ts";
export const WorkerAssignment = Schema.Struct({
  actor_uid: ActorUid,
  role: Schema.optionalKey(Schema.Literals(["apply", "explore", "review", "research"])),
  change: Schema.optionalKey(ChangeName),
  execution_id: ExecutionId,
  issue_id: IssueId,
  generation: Count,
  session_id: SessionId,
  prompt_id: MessageId,
  browser_layout: Schema.optionalKey(Schema.Literal("external-v1")),
});
export type WorkerAssignment = typeof WorkerAssignment.Type;
/** The omitted layout is retained legacy evidence, never a search fallback. */
export const workerBrowserDirectory = (
  assignment: Pick<WorkerAssignment, "session_id" | "browser_layout">,
  checkout = "/workspace",
) => {
  const segment = encodeURIComponent(assignment.session_id).replace(
    /[!'()*]/g,
    (character) => "%" + character.charCodeAt(0).toString(16).toUpperCase(),
  );
  if (!assignment.browser_layout && segment !== assignment.session_id)
    throw Error(
      "Legacy browser session identity needs explicit recovery; preserve original evidence and inspect the assignment before granting file access",
    );
  return `${assignment.browser_layout === "external-v1" ? "/tmp/abracode-browser" : checkout + "/.abracode/browser"}/${segment}`;
};
/** Retained pre-role assignments are Apply. Interpret this default without rewriting their wire identity. */
export const workerAssignmentRole = (assignment: WorkerAssignment) => assignment.role ?? "apply";
const call = {
  assignment: WorkerAssignment,
  message_id: MessageId,
  call_id: NonEmpty.check(Schema.isMaxLength(256)),
  agent: Agent.ID,
};
export const WorkerReport = Schema.Union([
  Schema.Struct({ ...call, tool: Schema.Literal("research_report"), input: ReportInputSchema }),
  Schema.Struct({
    ...call,
    tool: Schema.Literal("mermaid_verify"),
    input: DiagramVerifyInputSchema,
  }),
  Schema.Struct({
    ...call,
    tool: Schema.Literal("review_report"),
    input: workerReports.review_report.input,
  }),
  Schema.Struct({
    ...call,
    tool: Schema.Literal("review_changes"),
    input: workerReports.review_changes.input,
  }),
  Schema.Struct({
    ...call,
    tool: Schema.Literal("worker_question"),
    input: workerReports.worker_question.input,
  }),
  Schema.Struct({
    ...call,
    tool: Schema.Literal("worker_progress"),
    input: workerReports.worker_progress.input,
  }),
  Schema.Struct({
    ...call,
    tool: Schema.Literal("worker_wait"),
    input: workerReports.worker_wait.input,
  }),
  Schema.Struct({
    ...call,
    tool: Schema.Literal("worker_reply"),
    input: workerReports.worker_reply.input,
  }),
]);
export type WorkerReport = typeof WorkerReport.Type;

export const ReportReceipt = Schema.Struct({
  id: ContentHash,
  digest: ContentHash,
  result: Schema.Json,
});
