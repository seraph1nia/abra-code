import { WorkerReportRefusal } from "../errors.ts";
import { Effect } from "effect";
import type { SessionId } from "@abracode/contracts/identities";
import { workerReports } from "@abracode/contracts/workflow/worker-report";
import type { WorkerProgressPort } from "./worker-report-ports.ts";
import { assertActiveWorker } from "../opencode/session-authority.ts";
import type { Delivery } from "../sandbox/report-receipts.ts";

export function workerProgress(
  c: WorkerProgressPort,
  session: SessionId,
  input: typeof workerReports.worker_progress.input.Type,
  delivery?: Delivery,
  bytes?: Buffer,
) {
  if ("summary" in input)
    return c.obligations.progress(
      session,
      input.generation,
      input.summary,
      input.capture,
      input.references,
      delivery,
      bytes,
    );
  return Effect.gen(function* () {
    const { execution } = yield* assertActiveWorker(c, session, {
      generation: input.generation,
      issueId: input.read_evidence.issue_id,
      code: "WORKER_ASSIGNMENT",
      message: "An active assignment on this issue and generation is required",
    });
    const reviewingIssue =
      !!execution.configuration_snapshot?.sandbox && execution.active_role === "review";
    if (
      delivery &&
      !execution.worker_evidence?.some(
        (r) =>
          (reviewingIssue || (r.session_id === session && r.generation === input.generation)) &&
          r.issue_id === execution.issue_id &&
          r.request_id === input.read_evidence.request_id &&
          r.hash === input.read_evidence.hash,
      )
    )
      return yield* new WorkerReportRefusal(
        "WORKER_EVIDENCE",
        "This item is outside the sandbox assignment",
      );
    return yield* c.queries.evidence(input.read_evidence);
  });
}
