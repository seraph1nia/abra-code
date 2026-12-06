import { axFixtureEnvironment, axFixtureTask } from "../helpers/ax-fixture.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Reports } from "../../src/reporting/reports.ts";
import { CrewError } from "../../src/domain.ts";
import { scopeIdentity } from "../../src/work/scope.ts";
import { Effect } from "effect";
import { Agent } from "@opencode/schema/agent";
import { test } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import type { WorkerReport } from "@abracode/contracts/workflow/worker-report";
import { collectWorkerReport, type ReportActor } from "../../src/sandbox/report-channel.ts";
import type { Controller } from "../../src/workflow/controller.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { run } from "../effects.ts";
import { Obligations } from "../../src/workflow/obligations.ts";
import { Messages } from "../../src/workflow/messaging/messages.ts";
import { Records } from "../../src/storage/store.ts";
import { Coordination } from "../../src/workflow/coordination.ts";
import { reportDelivery } from "../../src/sandbox/report-receipts.ts";
import { WorkerReportRefusal } from "../../src/errors.ts";

function signal() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function mailbox(role: "review" | "research" = "review") {
  const session = Id.SessionId.make("ses_review"),
    prompt = Id.MessageId.make("msg_prompt");
  const contract = { goal: "Investigate", acceptance: ["Explain"], constraints: [] };
  const scope = {
    schema_version: 1 as const,
    revision: 1,
    contract,
    fingerprint: scopeIdentity(1, contract),
  };
  const f = await retainedExecution({
    current_phase: role === "review" ? "verifying" : "researching",
    workflow_policy: role === "review" ? "full-openspec" : "research-only",
    ...(role === "research" && { scope }),
    active_role: role,
    [role + "_session_id"]: session,
    prompt_id: prompt,
    worker_context_id: prompt,
    object_directory: Id.AbsolutePath.make("/fixture/objects"),
    base_commit: Id.Commit.make("a".repeat(40)),
    target_branch: Id.BranchName.make("main"),
    plan_fingerprint: Id.Fingerprint.make("a".repeat(64)),
  });
  const assignment = {
    browser_layout: "external-v1" as const,
    issue_id: f.execution.issue_id,
    execution_id: f.execution.execution_id,
    generation: 0,
    actor_uid: Id.ActorUid.make(randomUUID()),
    role,
    session_id: session,
    prompt_id: prompt,
  };
  const e = await run(
    f.records.commitOwned(f.execution, {
      sandbox_actor: {
        current: {
          assignment,
          name: "review",
          profile_uid: Id.AxProfileUid.make(randomUUID()),
          ax: axFixtureTask().ax,
          environment: axFixtureEnvironment,
        },
        earlier: [],
      },
    }),
  );
  const report: WorkerReport = {
    assignment,
    message_id: Id.MessageId.make("msg_tool"),
    call_id: "call-one",
    agent: Agent.ID.make("abra-review"),
    tool: "review_changes",
    input: {},
  };
  const answers: unknown[] = [];
  const actor: ReportActor = {
    poll: () => Effect.succeed(report),
    origin: () => Effect.succeed(prompt),
    capture: () => Effect.succeed(Buffer.from("")),
    answer: (_id, _a, response) =>
      Effect.sync(() => {
        answers.push(response);
      }),
  };
  const entered = signal(),
    release = signal();
  const c = {
    queries: {
      get: () => f.records.execution(e.issue_id).pipe(Effect.map((e) => e!)),
      capturedWorkerPrompt: () =>
        Effect.succeed({
          schema_version: 2,
          session_id: session,
          generation: 0,
          prompt_id: prompt,
          role,
          environment: { agent: report.agent },
          prepared: { profile: {} },
        }),
    },
    reports: {},
    obligations: {},
    communication: {},
    reviews: {
      reviewChanges: () =>
        Effect.promise(async () => {
          entered.resolve();
          await release.promise;
          return { files: [] };
        }),
    },
  } as unknown as Controller;
  return { ...f, e, assignment, report, actor, answers, entered, release, c };
}

test("stalled mailbox evidence leaves control and pause commits available and refuses its late answer", async () => {
  const f = await mailbox();
  const pending = run(collectWorkerReport(f.c, f.assignment, f.actor));
  await f.entered.promise;
  let failure: unknown;
  try {
    await run(
      f.records.coordination.with(
        () =>
          f.records.commitOwned(f.e, {
            error_or_recovery_reason: "unrelated authorized control committed",
          }),
        { waitSeconds: 0 },
      ),
    );
    await run(
      f.records.coordination.with(() => f.records.commitOwned(f.e, { stop_status: "requested" }), {
        waitSeconds: 0,
      }),
    );
  } catch (error) {
    failure = error;
  } finally {
    f.release.resolve();
  }
  const result = await pending.then(
    () => undefined,
    (e: unknown) => e,
  );
  assert.equal(failure, undefined);
  assert.match(String(result), /inactive assignment/);
  assert.deepEqual(f.answers, []);
});

function obligations(records: Records) {
  return new Obligations(
    records,
    {} as never,
    {} as never,
    records.coordination,
    Id.AbsolutePath.make("/fixture"),
    {} as never,
    () => Effect.void,
    {} as never,
  );
}

test("concurrent independent command owners and restarted mailbox replay retain the original progress result", async () => {
  const f = await mailbox();
  const report: WorkerReport = {
    ...f.report,
    tool: "worker_progress",
    input: { generation: 0, summary: "Observed candidate" },
  };
  const delivery = reportDelivery(report),
    session = f.assignment.session_id;
  const peer = new Records(f.records.store, new Coordination(f.locks));
  const observed = signal();
  let observations = 0;
  for (const records of [f.records, peer]) {
    const assigned = records.workerAssignment.bind(records);
    let first = true;
    records.workerAssignment = (session) =>
      assigned(session).pipe(
        Effect.flatMap((e) => {
          if (!first) return Effect.succeed(e);
          first = false;
          if (++observations === 2) observed.resolve();
          return Effect.promise(() => observed.promise).pipe(Effect.as(e));
        }),
      );
  }
  const owners = [obligations(f.records), obligations(peer)];
  const results = await Promise.all(
    owners.map((o) =>
      run(o.progress(session, 0, "Observed candidate", undefined, undefined, delivery)),
    ),
  );
  assert.deepEqual(results[0], results[1]);
  const committed = (await run(f.records.execution(f.e.issue_id)))!;
  assert.equal(committed.sandbox_actor!.receipts!.length, 1);
  const restarted = obligations(new Records(f.records.store, new Coordination(f.locks)));
  assert.deepEqual(
    await run(restarted.progress(session, 0, "Observed candidate", undefined, undefined, delivery)),
    results[0],
  );
  assert.equal((await run(f.records.execution(f.e.issue_id)))!.revision, committed.revision);
  await assert.rejects(
    run(
      restarted.progress(
        session,
        0,
        "Changed",
        undefined,
        undefined,
        reportDelivery({ ...report, input: { generation: 0, summary: "Changed" } }),
      ),
    ),
    /another request/,
  );
});

test("keyed question replay exposes its current answer and refuses changed identity", async () => {
  const f = await mailbox(),
    o = obligations(f.records),
    session = f.assignment.session_id;
  const input = {
    generation: 0,
    key: Id.ObligationKey.make("scope"),
    question: "Include migration?",
    owner: "supervisor" as const,
    scope: "scope",
  };
  const report: WorkerReport = { ...f.report, tool: "worker_question", input };
  const delivery = reportDelivery(report);
  const opened = await run(o.question(session, input, delivery));
  await run(
    f.records.update(f.e.issue_id, (e) => ({
      ...e,
      decisions: [
        { ...opened, status: "answered", answer: "Yes", resolved_at: opened.opened_at + 1 },
      ],
    })),
  );
  assert.equal((await run(o.question(session, input, delivery))).answer, "Yes");
  await assert.rejects(
    run(
      o.question(
        session,
        { ...input, question: "Different?" },
        reportDelivery({ ...report, input: { ...input, question: "Different?" } }),
      ),
    ),
    /another request/,
  );
  assert.equal((await run(f.records.execution(f.e.issue_id)))!.decisions!.length, 1);
});

test("native and mailbox research submissions wait outside global coordination and preserve one report", async (t) => {
  const f = await mailbox("research");
  const home = Id.AbsolutePath.make(await mkdtemp(join(tmpdir(), "abra-report-contention-")));
  t.onTestFinished(() => rm(home, { recursive: true, force: true }));
  let reads = 0;
  let retired = false;
  const reports = new Reports(
    home,
    f.records,
    {} as never,
    f.locks,
    {} as never,
    () => Effect.void,
    {
      assertClean: () =>
        retired
          ? Effect.fail(new CrewError("WORKSPACE_UNAVAILABLE", "Retired actor"))
          : Effect.promise(async () => {
              if (++reads === 1) {
                f.entered.resolve();
                await f.release.promise;
              }
            }),
    },
  );
  const input = {
    generation: 0,
    report_id: Id.ReportId.make("research-one"),
    conclusions: "Explained",
    findings: [],
    acceptance: [{ criterion: "Explain", met: true, evidence: "Observed" }],
    limitations: [],
  };
  const native = run(reports.submit(f.assignment.session_id, input));
  await f.entered.promise;
  const report: WorkerReport = { ...f.report, tool: "research_report", input };
  f.c.reports.submit = reports.submit;
  const waiting = signal();
  const withLock = f.locks.with.bind(f.locks);
  f.locks.with = (key, action, options) => {
    if (key.startsWith("report-")) waiting.resolve();
    return withLock(key, action, options);
  };
  const collected = run(
    collectWorkerReport(f.c, f.assignment, { ...f.actor, poll: () => Effect.succeed(report) }),
  );
  await waiting.promise;
  let control: unknown;
  try {
    await run(
      f.records.coordination.with(
        () => f.records.commitOwned(f.e, { error_or_recovery_reason: "control remains available" }),
        { waitSeconds: 0 },
      ),
    );
  } catch (error) {
    control = error;
  } finally {
    f.release.resolve();
  }
  const receipt = await native;
  await collected;
  assert.equal(control, undefined);
  assert.equal((await run(f.records.execution(f.e.issue_id)))!.report_receipt!.hash, receipt.hash);
  assert.deepEqual(f.answers, [
    { ok: true, result: { report_id: receipt.report_id, hash: receipt.hash } },
  ]);
  assert.match(await readFile(receipt.path, "utf8"), /Explained/);
  const before = (await run(f.records.execution(f.e.issue_id)))!;
  retired = true;
  const replay = await run(reports.submit(f.assignment.session_id, input));
  assert.deepEqual(replay, receipt);
  assert.equal((await run(f.records.execution(f.e.issue_id)))!.revision, before.revision);
  await assert.rejects(
    run(reports.submit(f.assignment.session_id, { ...input, conclusions: "Changed" })),
    /immutable/,
  );
});

test("mailbox preserves recoverable classifications and rejects foreign native provenance", async () => {
  const f = await mailbox();
  f.c.reviews.reviewChanges = () =>
    Effect.fail(new WorkerReportRefusal("REVIEW_COVERAGE", "Read all pages"));
  await run(collectWorkerReport(f.c, f.assignment, f.actor));
  assert.deepEqual(f.answers, [
    {
      ok: false,
      code: "REVIEW_COVERAGE",
      message: "Read all pages",
      action:
        "Inspect the report input and scoped evidence before submitting a corrected tool call.",
    },
  ]);
  await assert.rejects(
    run(
      collectWorkerReport(f.c, f.assignment, {
        ...f.actor,
        origin: () => Effect.succeed(Id.MessageId.make("msg_foreign")),
      }),
    ),
    /stale assignment/,
  );
  assert.equal(f.answers.length, 1);
});

test("research semantic refusals answer the mailbox and allow a corrected next call", async (t) => {
  const f = await mailbox("research");
  const home = Id.AbsolutePath.make(await mkdtemp(join(tmpdir(), "abra-report-refusal-")));
  t.onTestFinished(() => rm(home, { recursive: true, force: true }));
  const reports = new Reports(
    home,
    f.records,
    {} as never,
    f.locks,
    {} as never,
    () => Effect.void,
    { assertClean: () => Effect.void },
  );
  f.c.reports.submit = reports.submit;
  const input = {
    generation: 0,
    report_id: Id.ReportId.make("research-one"),
    conclusions: "Explained",
    findings: [],
    limitations: [],
    acceptance: [{ criterion: "Wrong criterion", met: true, evidence: "Observed" }],
  };
  const report: WorkerReport = { ...f.report, tool: "research_report", input };
  await run(
    collectWorkerReport(f.c, f.assignment, { ...f.actor, poll: () => Effect.succeed(report) }),
  );
  assert.equal((f.answers[0] as { code: string }).code, "REPORT_ACCEPTANCE");
  assert.equal((await run(f.records.execution(f.e.issue_id)))!.report_receipt, undefined);
  const wrongBase: WorkerReport = {
    ...report,
    call_id: "wrong-base",
    input: {
      ...input,
      acceptance: [{ criterion: "Explain", met: true, evidence: "Observed" }],
      findings: [
        {
          finding: "Source evidence",
          evidence: [
            { base: Id.Commit.make("b".repeat(40)), path: Id.SafeRelativePath.make("README.md") },
          ],
        },
      ],
    },
  };
  await run(
    collectWorkerReport(f.c, f.assignment, { ...f.actor, poll: () => Effect.succeed(wrongBase) }),
  );
  assert.equal((f.answers[1] as { code: string }).code, "REPORT_BASE");
  const corrected: WorkerReport = {
    ...report,
    call_id: "corrected",
    input: {
      ...input,
      acceptance: [{ criterion: "Explain", met: true, evidence: "Observed" }],
    },
  };
  await run(
    collectWorkerReport(f.c, f.assignment, { ...f.actor, poll: () => Effect.succeed(corrected) }),
  );
  assert.ok((await run(f.records.execution(f.e.issue_id)))!.report_receipt);
  assert.equal((f.answers[2] as { ok: boolean }).ok, true);
});

test("lost mailbox acknowledgement replays one captured evidence item after restart", async () => {
  const f = await mailbox();
  const capture = {
    kind: "screenshot" as const,
    request_id: Id.RequestId.make("capture-one"),
    path: Id.RelativePath.make("screen.png"),
    description: "Observed screen",
  };
  const report: WorkerReport = {
    ...f.report,
    tool: "worker_progress",
    input: { generation: 0, summary: "Captured", capture },
  };
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1cAAAAASUVORK5CYII=",
    "base64",
  );
  let captures = 0;
  f.c.obligations.progress = obligations(f.records).progress;
  const actor = {
    ...f.actor,
    poll: () => Effect.succeed(report),
    capture: () =>
      Effect.sync(() => {
        captures++;
        return png;
      }),
    answer: () => Effect.fail(new CrewError("TRANSPORT", "Acknowledgement lost")),
  };
  await assert.rejects(run(collectWorkerReport(f.c, f.assignment, actor)), /Acknowledgement lost/);
  const retained = (await run(f.records.execution(f.e.issue_id)))!;
  assert.equal(retained.worker_evidence!.length, 1);
  f.c.obligations.progress = obligations(
    new Records(f.records.store, new Coordination(f.locks)),
  ).progress;
  await run(
    collectWorkerReport(f.c, f.assignment, {
      ...actor,
      answer: (...args) => f.actor.answer(...args),
    }),
  );
  assert.equal(captures, 1);
  const replayed = (await run(f.records.execution(f.e.issue_id)))!;
  assert.equal(replayed.progress!.at, retained.progress!.at);
  assert.equal(replayed.worker_evidence!.length, 1);
  assert.equal(replayed.revision, retained.revision);
});

test("a pause during actor capture prevents late progress and preserves independently committed evidence", async () => {
  const f = await mailbox();
  const report: WorkerReport = {
    ...f.report,
    tool: "worker_progress",
    input: {
      generation: 0,
      summary: "Late capture",
      capture: {
        kind: "screenshot",
        request_id: Id.RequestId.make("late"),
        path: Id.RelativePath.make("screen.png"),
        description: "Late screen",
      },
    },
  };
  f.c.obligations.progress = obligations(f.records).progress;
  const pending = run(
    collectWorkerReport(f.c, f.assignment, {
      ...f.actor,
      poll: () => Effect.succeed(report),
      capture: () =>
        Effect.promise(async () => {
          f.entered.resolve();
          await f.release.promise;
          return Buffer.from("late bytes");
        }),
    }),
  );
  await f.entered.promise;
  const progress = {
    schema_version: 1 as const,
    generation: 0,
    session_id: f.assignment.session_id,
    at: 1,
    summary: "Retained independently",
    source: "worker" as const,
  };
  try {
    await run(f.records.commitOwned(f.e, { progress, stop_status: "requested" }));
  } finally {
    f.release.resolve();
  }
  await assert.rejects(pending, /inactive assignment|active worker/);
  const retained = (await run(f.records.execution(f.e.issue_id)))!;
  assert.deepEqual(retained.progress, progress);
  assert.equal(retained.worker_evidence, undefined);
  assert.equal(retained.sandbox_actor!.receipts, undefined);
  assert.deepEqual(f.answers, []);
});

test("wait and finding retries reuse their atomic command results", async () => {
  const f = await mailbox(),
    o = obligations(f.records),
    session = f.assignment.session_id;
  const question = {
    generation: 0,
    key: Id.ObligationKey.make("question"),
    question: "Which scope?",
    scope: "scope",
    owner: "supervisor" as const,
  };
  await run(o.question(session, question));
  const wait = {
    generation: 0,
    key: Id.ObligationKey.make("waiting"),
    kind: "user" as const,
    reference: question.key,
    condition: "Answer",
    owner: "supervisor",
    expires_in_ms: 1000,
  };
  const delivery = reportDelivery({ ...f.report, tool: "worker_wait", input: wait });
  const first = await run(o.wait(session, wait, delivery));
  await run(
    f.records.update(f.e.issue_id, (e) => ({ ...e, waits: [{ ...first, status: "cleared" }] })),
  );
  assert.deepEqual(await run(o.wait(session, wait, delivery)), first);
  const messages = new Messages(
    f.records,
    {} as never,
    {} as never,
    { assignment: (s: Id.SessionId) => f.records.workerAssignment(s) } as never,
    {} as never,
  );
  const finding = {
    generation: 0,
    request_id: Id.RequestId.make("finding-one"),
    action: "finding" as const,
    body: "Observed",
    evidence: [],
  };
  const findingDelivery = reportDelivery({
    ...f.report,
    call_id: "finding",
    tool: "worker_reply",
    input: finding,
  });
  const result = await run(messages.reply(session, finding, findingDelivery));
  const revision = (await run(f.records.execution(f.e.issue_id)))!.revision;
  assert.deepEqual(await run(messages.reply(session, finding, findingDelivery)), result);
  assert.equal((await run(f.records.execution(f.e.issue_id)))!.revision, revision);
  await assert.rejects(
    run(
      messages.reply(
        session,
        { ...finding, body: "Rebound" },
        reportDelivery({
          ...f.report,
          call_id: "finding",
          tool: "worker_reply",
          input: { ...finding, body: "Rebound" },
        }),
      ),
    ),
    /another request/,
  );
});

test("unmarked semantic-looking errors, transport and defects never become report guidance", async () => {
  for (const failure of [
    Effect.fail(new CrewError("REPORT_ACCEPTANCE", "Unmarked failure")),
    Effect.fail(new CrewError("SANDBOX_UNAVAILABLE", "Transport failed")),
    Effect.die(new Error("Implementation defect")),
  ]) {
    const f = await mailbox();
    f.c.reviews.reviewChanges = () => failure;
    await assert.rejects(run(collectWorkerReport(f.c, f.assignment, f.actor)));
    assert.equal(f.answers.length, 0);
  }
});

test("evidence transport absence and retained integrity failure remain unmarked owner failures", async () => {
  const f = await mailbox();
  const { captureEvidence, retainedEvidence } =
    await import("../../src/workflow/worker-evidence.ts");
  const input = {
    kind: "screenshot" as const,
    request_id: Id.RequestId.make("capture-owner"),
    path: Id.RelativePath.make("screen.png"),
    description: "Observed",
  };
  const absent = await run(
    Effect.result(captureEvidence(f.records.store, f.e, f.assignment.session_id, input)),
  );
  assert.equal(absent._tag, "Failure");
  if (absent._tag === "Failure") assert.ok(!(absent.failure instanceof WorkerReportRefusal));
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1cAAAAASUVORK5CYII=",
    "base64",
  );
  const prepared = await run(
    captureEvidence(f.records.store, f.e, f.assignment.session_id, input, png),
  );
  await run(prepared.persist);
  await run(
    f.records.store.set(
      Id.StorageKey.make("work/evidence/bytes/" + prepared.receipt.hash),
      "corrupted",
    ),
  );
  const result = await run(
    Effect.result(
      retainedEvidence(
        f.records.store,
        { ...f.e, worker_evidence: [prepared.receipt] },
        { issue_id: f.e.issue_id, request_id: input.request_id, hash: prepared.receipt.hash },
      ),
    ),
  );
  assert.equal(result._tag, "Failure");
  if (result._tag === "Failure") {
    assert.ok(!(result.failure instanceof WorkerReportRefusal));
    assert.match(result.failure.message, /integrity failed/);
  }
});
