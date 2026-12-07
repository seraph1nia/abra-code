import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Schema } from "effect";
import {
  MessagesPageSchema,
  FeedbackPageSchema,
  WorkerInspectionSchema,
  WorkItemSchema,
  DecisionSchema,
  DeclaredWaitSchema,
} from "@abracode/contracts/web/wire";

test("browser communication codecs distinguish native admission from retained answers and recovery", () => {
  const record = {
    schema_version: 1,
    request_id: "request-1",
    prompt_id: "msg_request",
    assignment_id: "msg_assignment",
    generation: 2,
    sender_session_id: "ses_abra",
    recipient_session_id: "ses_worker",
    role: "apply",
    type: "request",
    kind: "question",
    prompt: "Please answer",
    body: "Which path?",
    response: "answer",
    delivery: "queue",
    status: "admitted",
    created_at: "2026-11-15T10:00:00Z",
    response_recovery: {
      follow_up_id: "explicit-follow-up",
      prompt_id: "msg_recovery",
      prompt: "Answer the original request",
      created_at: "2026-11-15T10:01:00Z",
      completion_id: "msg_completed",
      completed_at: "2026-11-15T10:02:00Z",
      status: "admitted",
    },
  };
  const page = {
    entries: [{ record, native: "consumed", recovery_native: "consumed", native_state: "idle" }],
    total: 1,
    outstanding: 1,
    offset: 0,
    limit: 20,
    observed_at: "2026-11-15T10:03:00Z",
  };
  const decoded = Schema.decodeUnknownSync(MessagesPageSchema)(page);
  assert.deepEqual(decoded, page);
  assert.equal(decoded.outstanding, 1);
  for (const replacement of [
    { status: "answered" },
    { generation: -1 },
    { recipient_session_id: "../foreign" },
  ]) {
    assert.throws(() =>
      Schema.decodeUnknownSync(MessagesPageSchema)({
        ...page,
        entries: [{ record: { ...record, ...replacement } }],
      }),
    );
  }
});

test("decision and wait summaries retain native identities and honest legacy timing gaps", () => {
  const decision = {
    key: "database-choice",
    generation: 1,
    scope: "Storage",
    question: "Which database?",
    owner: "user",
    status: "open",
    session_id: "ses_worker",
    opened_at: 1200,
  };
  assert.deepEqual(Schema.decodeUnknownSync(DecisionSchema)(decision), decision);
  assert.throws(() => Schema.decodeUnknownSync(DecisionSchema)({ ...decision, owner: "browser" }));
  assert.throws(() => Schema.decodeUnknownSync(DecisionSchema)({ ...decision, opened_at: "1200" }));
  const wait = {
    key: "dependency-one",
    generation: 1,
    condition: "Dependency completes",
    owner: "supervisor",
    kind: "dependency",
    reference: "task-two",
    status: "waiting",
  };
  assert.deepEqual(Schema.decodeUnknownSync(DeclaredWaitSchema)(wait), wait);
  assert.throws(() =>
    Schema.decodeUnknownSync(DeclaredWaitSchema)({ ...wait, status: "successful" }),
  );
  const legacy = {
    issue_id: "task-one",
    title: "Old retained surface",
    priority: 1,
    issue_status: "in_progress",
    eligible: false,
    blockers: [],
    sessions: [],
    decisions: [decision],
    waits: [wait],
    attention: [{ id: "incident-one", status: "handled" }],
    progress: {
      generation: 1,
      summary: "Observed work",
      at: 1200,
      source: "worker",
      session_id: "ses_worker",
    },
  };
  const decoded = Schema.decodeUnknownSync(WorkItemSchema)(legacy);
  assert.deepEqual(decoded, legacy);
  assert.equal(decoded.waits?.[0].expires_at, undefined);
  assert.equal(decoded.outcome, undefined);
});

test("browser review and worker codecs reject malformed consumed fields and preserve unavailable evidence", () => {
  const finding = {
    id: "finding-one",
    source_id: "check-one",
    revision: "revision-one",
    head: "a".repeat(40),
    kind: "check",
    text: "Validation could not be read",
    blocking: true,
    evidence_unavailable: "Provider unavailable",
  };
  const page = {
    issue_id: "task-one",
    generation: 0,
    page: 0,
    page_size: 20,
    findings: [finding],
    history: [],
    actions: [],

    finding_total: 1,
    history_total: 0,
    action_total: 0,
  };
  const decoded = Schema.decodeUnknownSync(FeedbackPageSchema)(page);
  assert.deepEqual(decoded, page);
  assert.equal(decoded.observation, undefined);
  assert.throws(() =>
    Schema.decodeUnknownSync(FeedbackPageSchema)({
      ...page,
      findings: [{ ...finding, blocking: "false" }],
    }),
  );
  const worker = {
    id: "ses_worker",
    role: "apply",
    busy: true,
    executing: false,
    native_activity: "queued",
    observed_at: "2026-11-15T10:00:00Z",
    note: "Pending native prompt",
  };
  assert.deepEqual(Schema.decodeUnknownSync(WorkerInspectionSchema)(worker), worker);
  assert.throws(() =>
    Schema.decodeUnknownSync(WorkerInspectionSchema)({ ...worker, native_activity: "successful" }),
  );
  assert.throws(() =>
    Schema.decodeUnknownSync(WorkerInspectionSchema)({ ...worker, observed_at: "invalid" }),
  );
});
