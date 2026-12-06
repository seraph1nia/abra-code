import { Effect } from "effect";
import type { CheckpointOwner } from "@abracode/contracts/web/workspace-wire";
import type { SessionId } from "@abracode/contracts/identities";
import type { ManagedExecution } from "../domain.ts";
import type { Records } from "../storage/store.ts";
import { WorkflowError } from "../errors.ts";

export const checkpointOwner = (e: ManagedExecution): CheckpointOwner =>
  e.setup
    ? {
        kind: "setup",
        repository_id: e.repository_id,
        execution_id: e.execution_id,
        generation: e.control_generation,
      }
    : {
        kind: "issue",
        issue_id: e.issue_id,
        execution_id: e.execution_id,
        generation: e.control_generation,
      };

/** A native form has exactly one retained owner, including repository setup. Read-only. */
export function checkpointClaim(records: Records, session: SessionId, form: string) {
  return Effect.gen(function* () {
    const [issues, setups] = yield* Effect.all([records.executions, records.setupScan]);
    const claims = [...issues, ...setups.values].flatMap((e) => [
      ...e.approval_receipts
        .filter((a) => a.session_id === session && a.form_id === form)
        .map(() => e),
      ...(e.decisions ?? [])
        .filter((d) => d.form_session === session && d.form_id === form)
        .map(() => e),
    ]);
    if (claims.length > 1)
      return yield* new WorkflowError(
        "AMBIGUOUS_FORM",
        "Multiple retained owners claim this native form",
      );
    return claims[0];
  });
}

export function assertCheckpointClaim(
  records: Records,
  expected: ManagedExecution,
  session: SessionId,
  form: string,
) {
  return Effect.gen(function* () {
    const current = yield* checkpointClaim(records, session, form);
    if (
      !current ||
      current.execution_id !== expected.execution_id ||
      current.control_generation !== expected.control_generation ||
      !!current.setup !== !!expected.setup ||
      (expected.setup
        ? current.repository_id !== expected.repository_id
        : current.issue_id !== expected.issue_id)
    )
      return yield* new WorkflowError("STALE_FORM", "Checkpoint owner changed");
    return current;
  });
}
