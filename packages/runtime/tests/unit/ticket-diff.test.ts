import * as Id from "@abracode/contracts/identities";
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { type WorkItem } from "../../src/visibility/protocol.ts";
import { section } from "../../src/presentation/work-state.ts";

test("display sections distinguish actionable gates, activity, dependency blocks, capacity and closure", () => {
  const item: WorkItem = {
    issue_id: Id.IssueId.make("abra-1"),
    title: "Example",
    priority: 2,
    issue_status: "open",
    sessions: [],
    eligible: true,
    blockers: [],
  };
  const classify = (changes: Partial<WorkItem>) => section({ ...item, ...changes });
  assert.equal(classify({}), "queued");
  assert.equal(
    classify({ eligible: false, blocker_details: [{ code: "capacity", message: "full" }] }),
    "queued",
  );
  assert.equal(
    classify({ eligible: false, blocker_details: [{ code: "dependency", message: "waiting" }] }),
    "blocked",
  );
  assert.equal(
    classify({
      phase: "applying",
      issue_status: "in_progress",
      eligible: false,
      blocker_details: [
        { code: "execution", message: "resume" },
        { code: "status", message: "in progress" },
      ],
    }),
    "working",
  );
  for (const phase of ["awaiting_plan_approval", "awaiting_merge", "recovery_required"] as const)
    assert.equal(classify({ phase }), "attention");
  for (const phase of ["failed", "interrupted", "blocked"] as const)
    assert.equal(classify({ phase }), "blocked");
  assert.equal(classify({ phase: "completed", issue_status: "closed" }), "done");
  assert.equal(classify({ phase: "applying", issue_status: "closed" }), "attention");
  const future = { phase: "queued" as const };
  Reflect.set(future, "phase", "future-phase");
  assert.equal(classify(future), "other");
  assert.equal(classify({ phase: "completed", issue_status: "in_progress" }), "attention");
});

test("routine CI waits stay out of recovery while durable questions and expired waits identify their owner", () => {
  const base: WorkItem = {
    issue_id: Id.IssueId.make("abra-1"),
    title: "Example",
    priority: 2,
    issue_status: "in_progress",
    phase: "awaiting_merge",
    sessions: [],
    eligible: false,
    blockers: [],
  };
  const waiting = {
    ...base,
    delivery_wait: {
      category: "waiting" as const,
      code: Id.ErrorCode.make("CI_PENDING"),
      reason: "Required check pending",
      owner: "CI",
      fingerprint: Id.Commit.make("a".repeat(40)),
      attempts: 1,
      observed_at: 0,
      next_check_at: 30000,
    },
  };
  assert.equal(section(waiting), "working");
  const question = {
    schema_version: 1 as const,
    key: Id.ObligationKey.make("format"),
    generation: 0,
    scope: "Persistence",
    question: "Which format?",
    owner: "user" as const,
    session_id: Id.SessionId.make("ses_worker"),
    opened_at: 0,
    status: "open" as const,
  };
  assert.equal(section({ ...waiting, decisions: [question] }), "attention");
  assert.equal(section({ ...base, phase: "researching", delivery_wait: undefined }), "working");
  assert.equal(
    section({
      ...base,
      waits: [
        {
          schema_version: 1,
          key: Id.ObligationKey.make("dep"),
          generation: 0,
          kind: "dependency",
          reference: Id.IssueId.make("abra-2"),
          condition: "Dependency closed",
          owner: "deployment owner",
          expires_in_ms: 1000,
          session_id: Id.SessionId.make("ses_worker"),
          started_at: 0,
          expires_at: 1000,
          next_check_at: 1000,
          status: "expired",
        },
      ],
    }),
    "attention",
  );
});
