import type { Effect } from "effect";
import type { IssueId, SessionId, RequestId, ContentHash } from "@abracode/contracts/identities";
import type { ReportProducer } from "@abracode/contracts/presentation/report-document";
import type { ReportExportSchema } from "@abracode/contracts/presentation/report-export-contract";
import type { BindingSelection, BindingRead } from "@abracode/contracts/web/bindings";
import type { CrewError } from "../domain.ts";
import type {
  ReportInputSchema,
  ReportReceiptSchema,
  VisualRenderRequestSchema,
  VisualBuild,
} from "./report-contracts.ts";

type Result<A> = Effect.Effect<A, CrewError>;
export interface ResearchCommands {
  submit(
    session: SessionId,
    input: typeof ReportInputSchema.Type,
  ): Result<typeof ReportReceiptSchema.Type & { visual?: VisualBuild }>;
}
export interface ReportCommands extends ResearchCommands {
  exportDocument(
    issue: IssueId,
    request: RequestId,
    hash: ContentHash,
  ): Result<typeof ReportExportSchema.Type>;
  readExport(
    issue: IssueId,
    request: RequestId,
    hash: ContentHash,
    exporter: ContentHash,
  ): Result<typeof ReportExportSchema.Type & { html: string }>;
  readDocument(
    issue: IssueId,
    request: RequestId,
    hash: ContentHash,
  ): Result<{ json: string; hash: ContentHash; bytes: number }>;
  saveSurface(
    session: SessionId,
    issue: IssueId,
    request: typeof VisualRenderRequestSchema.Type,
    observe: (selection: BindingSelection) => Result<BindingRead>,
  ): Result<VisualBuild>;
  generate(
    session: SessionId,
    issue: IssueId,
    request: typeof VisualRenderRequestSchema.Type,
    producer?: ReportProducer,
  ): Result<VisualBuild>;
  readonly reconcile: Result<void>;
}
