import { FixtureRecords } from "./fixture-records.ts";
import { Coordination } from "../../src/workflow/coordination.ts";
import { Effect, Schema } from "effect";
import { ApprovalSchema } from "@abracode/contracts/primitives";
import { CrewError, type ExecutionDraft } from "../../src/domain.ts";
import * as Id from "@abracode/contracts/identities";
import { Records } from "../../src/storage/store.ts";
import { MemoryStore, TestLocks } from "../fixtures.ts";
import { run } from "../effects.ts";

export async function retainedExecution(fields: Partial<ExecutionDraft> = {}) {
  const locks = new TestLocks();
  const records = new FixtureRecords(new MemoryStore(), new Coordination(locks));
  const execution: ExecutionDraft = {
    schema_version: 1,
    revision: 1,
    control_generation: 0,
    issue_id: Id.IssueId.make("abra-1"),
    execution_id: Id.ExecutionId.make("execution-one"),
    repository_id: Id.RepositoryId.make("api"),
    branch: Id.BranchName.make("work/one"),
    openspec_change: Id.ChangeName.make("work-one"),
    workflow_policy: "full-openspec",
    current_phase: "provisioning",
    approval_receipts: [],
    updated_at: Id.timestampAt(0),
    plan_approval_required: true,
    merge_approval_required: true,
    delivery_policy: "github-pr",
    effective_policy: {
      verification: [],
      delivery: "github-pr",
      plan_approval: true,
      merge_approval: true,
      merge_method: "merge",
      ci_policy: "all-reported",
      allow_no_checks: false,
      diagnostic_turns: 0,
      repair_rounds: 0,
    },
    ...fields,
  };
  const saved = await run(records.create(execution));
  return { execution: saved, records, locks };
}

const approvalRecord = Schema.Struct({ approval_receipts: Schema.Array(ApprovalSchema) });

export function interruptApprovalWrite(records: Records, recordKey: string, form: Id.FormId) {
  const set = records.store.set.bind(records.store);
  records.store.set = (key, value) => {
    if (
      key === recordKey &&
      Schema.is(approvalRecord)(value) &&
      value.approval_receipts.some((a) => a.form_id === form && (a.authorized_at || a.rejected_at))
    ) {
      records.store.set = set;
      return Effect.fail(new CrewError("STORAGE", "Approval receipt interrupted"));
    }
    return set(key, value);
  };
}
