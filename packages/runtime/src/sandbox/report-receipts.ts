import { Schema } from "effect";
import {
  WorkerAssignment,
  workerAssignmentRole,
  type WorkerReport,
} from "@abracode/contracts/workflow/worker-report";
import { ContentHash } from "@abracode/contracts/identities";
import { ensure, type Execution } from "../domain.ts";
import { isActiveWorker } from "../workflow/worker-assignment.ts";
import { sha256Json } from "../digest.ts";
import { WorkerReportRefusal } from "../errors.ts";

export type Delivery = {
  readonly assignment: WorkerAssignment;
  readonly id: ContentHash;
  readonly digest: ContentHash;
};
export function reportDelivery(report: WorkerReport): Delivery {
  return {
    assignment: report.assignment,
    id: ContentHash.make(sha256Json([report.assignment, report.message_id, report.call_id])),
    digest: ContentHash.make(sha256Json(report)),
  };
}
export function assertAssignment(e: Execution, a: WorkerAssignment) {
  ensure(
    e.sandbox_actor?.current.assignment.actor_uid === a.actor_uid &&
      e.sandbox_actor.current.assignment.generation === a.generation &&
      e.execution_id === a.execution_id &&
      e.issue_id === a.issue_id &&
      e.prompt_id === a.prompt_id &&
      isActiveWorker(e, a.session_id, { role: workerAssignmentRole(a), generation: a.generation }),
    "WORKER_ASSIGNMENT",
    "Sandbox report belongs to an inactive assignment",
  );
}
export function priorReport(e: Execution, delivery: Delivery) {
  assertAssignment(e, delivery.assignment);
  const prior = e.sandbox_actor!.receipts?.find((item) => item.id === delivery.id);
  ensure(
    !prior || prior.digest === delivery.digest,
    "REPORT_REBIND",
    "Tool call ID already identifies another request",
  );
  return prior;
}
/** Include the receipt in the same execution write as the user-visible effect. */
export function recordReport(e: Execution, delivery: Delivery | undefined, result: Schema.Json) {
  if (!delivery) return {};
  if (priorReport(e, delivery)) return {};
  const receipts = e.sandbox_actor!.receipts ?? [];
  if (receipts.length >= 512)
    throw new WorkerReportRefusal(
      "REPORT_LIMIT",
      "The assignment has reached its retained tool call limit",
      "Ask Abra to inspect retained task limits; do not repeat the same report.",
    );
  return {
    sandbox_actor: {
      ...e.sandbox_actor!,
      receipts: [...receipts, { id: delivery.id, digest: delivery.digest, result }],
    },
  };
}
