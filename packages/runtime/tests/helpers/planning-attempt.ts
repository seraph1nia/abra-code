import { Schema } from "effect";
import * as Id from "@abracode/contracts/identities";
import type { Execution } from "../../src/domain.ts";
import {
  PlanningAttemptSchema,
  type PlanningAttempt,
} from "../../src/workflow/planning-contracts.ts";

export function planningAttempt(e: Execution, overrides: Partial<PlanningAttempt> = {}) {
  const head = Id.Commit.make("a".repeat(40));
  const fingerprint = Id.Fingerprint.make("b".repeat(64));
  return Schema.decodeSync(PlanningAttemptSchema)({
    schema_version: 1,
    id: fingerprint,
    request_id: "planning-request",
    input: fingerprint,
    sender: "ses_supervisor",
    action: "replan",
    generation: e.control_generation,
    operation_id: e.operation?.id ?? "planning-operation",
    issue_id: e.issue_id,
    repository_id: e.repository_id,
    execution_id: e.execution_id,
    actor_uid: e.sandbox_actor?.current.assignment.actor_uid ?? "actor",
    object_directory: e.object_directory ?? "/fixture/objects",
    branch: e.branch,
    change: e.openspec_change,
    schema_hash: "b".repeat(64),
    at: Id.timestampAt(1),
    expected_head: head,
    expected_fingerprint: fingerprint,
    prior: { phase: "planning", approvals: [] },
    provenance: { kind: "trusted", commit: head },
    source: { head, fingerprint, index: head, candidate: head },
    pinned: true,
    stage: "planning",
    admissions: [
      {
        generation: e.control_generation,
        session_id: "ses_explore",
        prompt_id: "msg_explore",
        context_id: "msg_explore",
      },
    ],
    continuations: [],
    violations: [],
    ...overrides,
  });
}
