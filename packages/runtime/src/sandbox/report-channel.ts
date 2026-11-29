import { prepareDiagrams } from "../reporting/diagrams.ts";
import { Effect, Schema } from "effect";
import { WorkerReport, type WorkerAssignment } from "@abracode/contracts/workflow/worker-report";
import type { MessageId } from "@abracode/contracts/identities";
import type { Controller } from "../workflow/controller.ts";
import { workerProgress } from "../workflow/worker-report.ts";
import { verifiedWorkerCaller } from "../opencode/tool-caller.ts";
import { tryDomainValue } from "../effect.ts";
import { CrewError } from "../domain.ts";
import { decode } from "../decode.ts";
import { priorReport, reportDelivery } from "./report-receipts.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import type { Coordination } from "../workflow/coordination.ts";
import { stripUndefined } from "../json-wire.ts";

export interface ReportActor {
  poll(assignment: WorkerAssignment): Effect.Effect<unknown, CrewError>;
  origin(report: WorkerReport): Effect.Effect<MessageId | undefined, CrewError>;
  capture(report: WorkerReport): Effect.Effect<Buffer, CrewError>;
  answer(
    id: string,
    assignment: WorkerAssignment,
    response: Schema.Json,
  ): Effect.Effect<void, CrewError>;
}
export const collectWorkerReport = Effect.fn("Sandbox.collectWorkerReport")(function* (
  c: Controller,
  coordination: Coordination,
  assignment: WorkerAssignment,
  actor: ReportActor,
) {
  const received = yield* actor.poll(assignment);
  if (received === null) return false;
  const report = yield* decode(WorkerReport, received, "Sandbox worker report");
  const session = assignment.session_id;
  if (
    canonicalJSON(report.assignment) !== canonicalJSON(assignment) ||
    ("generation" in report.input && report.input.generation !== assignment.generation) ||
    (report.tool.startsWith("review_") && assignment.role !== "review") ||
    (report.tool === "research_report" && assignment.role !== "research")
  )
    return yield* new CrewError("WORKER_ASSIGNMENT", "Sandbox supplied a different assignment");
  const delivery = reportDelivery(report);
  const current = () => c.get(assignment.issue_id);
  const initial = yield* current();
  const existing = yield* tryDomainValue(priorReport, initial, delivery);
  yield* verifiedWorkerCaller(
    initial,
    { sessionID: session, agent: report.agent },
    c.queries.capturedWorkerPrompt(initial),
    actor.origin(report),
  );
  const bytes =
    !existing &&
    report.tool === "worker_progress" &&
    "capture" in report.input &&
    report.input.capture
      ? yield* actor.capture(report)
      : undefined;
  const response = yield* Effect.result(
    coordination.with(() =>
      Effect.gen(function* () {
        const e = yield* current();
        const prior = yield* tryDomainValue(priorReport, e, delivery);
        if (prior) {
          if (report.tool === "worker_question") {
            const decision = e.decisions?.find(
              (d) =>
                d.generation === assignment.generation &&
                d.session_id === session &&
                d.key === report.input.key,
            );
            if (decision) return decision;
          }
          return prior.result;
        }
        switch (report.tool) {
          case "research_report": {
            const receipt = yield* c.researchReport(session, report.input);
            return { report_id: receipt.report_id, hash: receipt.hash };
          }
          case "mermaid_verify": {
            const { assets: _assets, ...result } = yield* prepareDiagrams(report.input.diagrams);
            return result;
          }
          case "review_changes":
            return yield* c.reviewChanges(session, report.input.offset, report.input.file);
          case "review_report": {
            const a = report.input;
            const reviewed = yield* c.reviewReport(
              session,
              a.passed,
              a.findings,
              a.scope_status,
              a.spec_verification,
              a.patch_assessments,
            );
            return { accepted: true, fingerprint: reviewed.review_receipt!.fingerprint };
          }
          case "worker_question":
            return yield* c.workerQuestion(session, report.input, delivery);
          case "worker_wait":
            return yield* c.workerWait(session, report.input, delivery);
          case "worker_reply":
            return yield* c.workerReply(session, report.input, delivery);
          case "worker_progress":
            return yield* workerProgress(c, session, report.input, delivery, bytes);
        }
      }),
    ),
  );
  // Repeat ownership validation before releasing retained evidence or answers to the actor.
  yield* tryDomainValue(priorReport, yield* current(), delivery);
  if (response._tag === "Failure") {
    const code = response.failure.code;
    if (
      ![
        "REVIEW_COVERAGE",
        "REVIEW_OFFSET",
        "REVIEW_CONTRADICTION",
        "SPEC_VERIFICATION_REQUIRED",
        "WORKER_EVIDENCE",
        "REPORT_LIMIT",
        "DECISION_CONFLICT",
        "WAIT_REFERENCE",
        "WAIT_LIMIT",
        "WAIT_REBIND",
        "DECISION_KEY",
        "DECISION_OWNER",
        "DECISION_REBIND",
        "MESSAGE_REPLY",
      ].includes(code)
    )
      return yield* response.failure;
    yield* actor.answer(delivery.id, assignment, {
      ok: false,
      code,
      ...(code === "WAIT_REFERENCE" && { message: response.failure.message }),
    });
  } else
    yield* actor.answer(
      delivery.id,
      assignment,
      yield* decode(
        Schema.Json,
        stripUndefined({ ok: true, result: response.success }),
        "Worker reply",
      ),
    );
  return true;
});
