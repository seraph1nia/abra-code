import type { Approval, ManagedExecution } from "../domain.ts";

export function targetReceipts(e: ManagedExecution, kind: Approval["kind"]) {
  const identity = kind === "plan" ? e.plan_fingerprint : e.delivered_commit;
  const matching = e.approval_receipts.filter((r) => r.kind === kind && r.fingerprint === identity);
  const conflict = matching.findLastIndex((r) => Boolean(r.conflicting_native_answer));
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
