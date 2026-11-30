import { workerProgress } from "../../workflow/worker-report.ts";
import { Effect, Schema } from "effect";
import { ArtifactId } from "@abracode/contracts/identities";
import { workerReports } from "@abracode/contracts/workflow/worker-report";
import type {
  WorkerProgressPort,
  WorkerReplyCommands,
} from "../../workflow/worker-report-ports.ts";
import type { ObligationCommands } from "../../workflow/obligation-commands.ts";
import type { ResearchCommands } from "../../reporting/commands.ts";
import type {
  SpecStatusSchema,
  ApplyStatusSchema,
  InstructionsSchema,
} from "../../openspec/contracts.ts";
import type { ArtifactId as ArtifactIdentity } from "@abracode/contracts/identities";
import type { CrewError, Execution } from "../../domain.ts";
interface WorkerToolsPort extends WorkerProgressPort {
  readonly reports: ResearchCommands;
  readonly obligations: Pick<ObligationCommands, "question" | "progress" | "wait">;
  readonly communication: WorkerReplyCommands;
  readonly queries: WorkerProgressPort["queries"] & {
    specStatus(e: Execution): Effect.Effect<typeof SpecStatusSchema.Type, CrewError>;
    specApply(e: Execution): Effect.Effect<typeof ApplyStatusSchema.Type, CrewError>;
    specInstructions(
      e: Execution,
      artifact: ArtifactIdentity,
    ): Effect.Effect<typeof InstructionsSchema.Type, CrewError>;
  };
}
import { ReportInputSchema } from "../../reporting/report-contracts.ts";
import { assertActiveWorker } from "../session-authority.ts";
import { toolOutputs } from "../tool-contracts.ts";
import { defineTool as define, type DefinedTool } from "../tool-definition.ts";

export function workerTools(c: WorkerToolsPort): DefinedTool[] {
  return [
    define({
      name: "worker_reply",
      ...workerReports.worker_reply,
      access: "worker",
      output: toolOutputs.worker_reply,
      run: (a, s) => c.communication.reply(s, a),
    }),
    define({
      name: "research_report",
      output: toolOutputs.research_report,
      description:
        "Submit the assigned immutable research report for controller publication outside the worktree.",
      input: ReportInputSchema,
      access: "worker",
      run: (a, s) => c.reports.submit(s, a),
    }),
    define({
      name: "worker_question",
      output: toolOutputs.worker_question,
      ...workerReports.worker_question,
      access: "worker",
      run: (a, s) => c.obligations.question(s, a),
    }),
    define({
      name: "worker_progress",
      ...workerReports.worker_progress,
      output: toolOutputs.worker_progress,
      access: "worker",
      run: (input, session) => workerProgress(c, session, input),
    }),
    define({
      name: "worker_wait",
      output: toolOutputs.worker_wait,
      ...workerReports.worker_wait,
      access: "worker",
      run: (a, s) => c.obligations.wait(s, a),
    }),
    define({
      name: "spec",
      output: toolOutputs.spec,
      description:
        "Read the assigned OpenSpec change status or instructions. Does not modify workflow state.",
      input: Schema.Struct({
        action: Schema.Literals(["status", "instructions", "apply"]),
        artifact: Schema.optional(ArtifactId),
      }).check(
        Schema.makeFilter(
          (a) => a.action !== "instructions" || !!a.artifact || "Instructions require an artifact",
        ),
      ),
      access: "worker",
      run: (a, s) =>
        Effect.gen(function* () {
          const { execution: e } = yield* assertActiveWorker(c, s);
          return yield* a.action === "status"
            ? c.queries.specStatus(e)
            : a.action === "apply"
              ? c.queries.specApply(e)
              : c.queries.specInstructions(e, a.artifact!);
        }),
    }),
  ];
}
