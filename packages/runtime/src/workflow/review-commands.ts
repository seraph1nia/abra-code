import type { PRScreenshot } from "@abracode/contracts/workflow/review-contracts";
import type { Effect } from "effect";
import type { RelativePath, SessionId } from "@abracode/contracts/identities";
import type { ScopeDispositionSchema } from "@abracode/contracts/workflow/correction-contracts";
import type {
  SpecVerification,
  PatchAssessment,
} from "@abracode/contracts/workflow/review-contracts";
import type { CrewError, Execution } from "../domain.ts";
import type { ReviewChangesPage } from "../git/review-changes.ts";
import type { Delivery } from "../sandbox/report-receipts.ts";

export interface ReviewCommands {
  reviewChanges(
    session: SessionId,
    offset?: number,
    file?: RelativePath,
  ): Effect.Effect<typeof ReviewChangesPage.Type, CrewError>;
  reviewReport(
    session: SessionId,
    passed: boolean,
    findings: string,
    scope?: typeof ScopeDispositionSchema.Type,
    verification?: SpecVerification,
    assessments?: typeof PatchAssessment.Type,
    delivery?: Delivery,
    screenshot?: PRScreenshot,
  ): Effect.Effect<Execution, CrewError>;
}
