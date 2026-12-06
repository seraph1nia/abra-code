import type { Approval, ManagedExecution } from "../domain.ts";

/** Older records may retain both pieces of evidence without an explicit conflict marker. */
export function conflictingAnswer(receipt: Approval) {
  return (
    receipt.conflicting_native_answer ??
    (receipt.response_intent?.authorize === false && receipt.authorized_at
      ? "approved"
      : receipt.response_intent?.authorize === true && receipt.rejected_at
        ? "rejected"
        : undefined)
  );
}

export function targetReceipts(e: ManagedExecution, kind: Approval["kind"]) {
  const identity = kind === "plan" ? e.plan_fingerprint : e.delivered_commit;
  const matching = e.approval_receipts.filter((r) => r.kind === kind && r.fingerprint === identity);
  const conflict = matching.findLastIndex((r) => Boolean(conflictingAnswer(r)));
  return { conflict: conflict >= 0, current: matching.slice(conflict + 1) };
}

export function planConflictOnStartedWork(e: ManagedExecution) {
  if (
    e.setup ||
    e.plan_approval_required === false ||
    ![
      "applying",
      "verifying",
      "researching",
      "archiving",
      "delivering",
      "awaiting_merge",
      "cleaning",
    ].includes(e.current_phase)
  )
    return false;
  const { conflict, current } = targetReceipts(e, "plan");
  return conflict && !current.some((r) => r.authorized_at);
}
