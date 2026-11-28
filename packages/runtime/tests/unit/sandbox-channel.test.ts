import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { Effect, Schema } from "effect";
import { test } from "vite-plus/test";
import { WorkerReport } from "@abracode/contracts/workflow/worker-report";
import * as Id from "@abracode/contracts/identities";
import { fixture } from "../fixtures.ts";
import { run } from "../effects.ts";
import { collectWorkerReport, type ReportActor } from "../../src/sandbox/report-channel.ts";
import { CrewError } from "../../src/domain.ts";

test("a lost controller reply retains one question and a fresh collector returns the recorded answer", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const p = (await run(f.records.project(Id.RepositoryId.make("api"))))!;
  p.plan_approval = false;
  await run(f.records.saveProject(p));
  const { issue } = await run(
    f.controller.createWork(
      {
        repository_id: p.id,
        title: "Parser",
        description: "Handle decimals",
        workflow_policy: "lightweight-fix",
        scope: { goal: "parse", acceptance: ["decimal"], constraints: [] },
        request_id: Id.RequestId.make("parser"),
      },
      Id.SessionId.make("ses_supervisor"),
    ),
  );
  let e = await run(f.controller.start(issue.id, Id.SessionId.make("ses_supervisor")));
  const uid = randomUUID(),
    session = e.apply_session_id!,
    prompt = e.prompt_id!;
  e = await run(
    f.records.commitOwned(e, {
      sandbox_actor: { name: "owned", uid, template: "worker", generation: e.control_generation },
    }),
  );
  const context = await run(f.controller.queries.capturedWorkerPrompt(e));
  const assignment = {
    actor_uid: uid,
    session_id: session,
    prompt_id: prompt,
    generation: e.control_generation,
    execution_id: e.execution_id,
    issue_id: e.issue_id,
  };
  const report = Schema.decodeSync(WorkerReport)({
    assignment,
    message_id: "msg_report",
    call_id: "call-1",
    agent: context.environment.agent,
    tool: "worker_question",
    input: {
      key: "decimal",
      generation: assignment.generation,
      question: "Which separator?",
      scope: "Decimal parser",
      owner: "supervisor",
    },
  });
  let response: unknown;
  const actor: ReportActor = {
    poll: () => Effect.succeed(report),
    origin: () => Effect.succeed(prompt),
    capture: () => Effect.die("unexpected capture"),
    answer: () => Effect.fail(new CrewError("LOST_REPLY", "Reply lost")),
  };
  const collect = (a: ReportActor) =>
    run(collectWorkerReport(f.controller, f.records.coordination, assignment, a));
  await assert.rejects(collect(actor), /Reply lost/);
  let saved = (await run(f.records.execution(issue.id)))!;
  assert.equal(saved.decisions?.length, 1);
  assert.equal(saved.sandbox_actor?.receipts?.length, 1);
  await run(
    f.controller.decision(
      issue.id,
      Id.ObligationKey.make("decimal"),
      assignment.generation,
      Id.SessionId.make("ses_supervisor"),
      "answer",
      "Use a dot",
    ),
  );
  const reconnected = {
    ...actor,
    answer: (_id: string, _a: typeof assignment, result: Schema.Json) =>
      Effect.sync(() => {
        response = result;
      }),
  };
  await collect(reconnected);
  assert.equal((response as { result: { answer: string } }).result.answer, "Use a dot");
  await assert.rejects(
    collect({
      ...reconnected,
      poll: () =>
        Effect.succeed({ ...report, input: { ...report.input, question: "Changed question" } }),
    }),
    /already identifies/,
  );
  await assert.rejects(
    collect({ ...reconnected, origin: () => Effect.succeed(Id.MessageId.make("msg_foreign")) }),
    /stale assignment/,
  );
  const foreignRead = {
    ...report,
    call_id: "another",
    tool: "worker_progress",
    input: {
      generation: assignment.generation,
      read_evidence: { issue_id: issue.id, request_id: "unrelated", hash: "a".repeat(64) },
    },
  };
  await collect({ ...reconnected, poll: () => Effect.succeed(foreignRead) });
  assert.deepEqual(response, { ok: false, code: "WORKER_EVIDENCE" });
  saved = (await run(f.records.execution(issue.id)))!;
  await run(f.records.commitOwned(saved, { stop_status: "requested" }));
  await assert.rejects(collect(reconnected), /inactive assignment/);
});

test("candidate adoption rejects stale scope and a dirty worktree, then resumes the staged commit", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const p = (await run(f.records.project(Id.RepositoryId.make("api"))))!;
  p.plan_approval = false;
  await run(f.records.saveProject(p));
  const { issue } = await run(
    f.controller.createWork(
      {
        repository_id: p.id,
        title: "Scoped parser",
        description: "Fix parser",
        workflow_policy: "lightweight-fix",
        scope: { goal: "parse", acceptance: ["decimal"], constraints: [] },
        request_id: Id.RequestId.make("parser-adopt"),
      },
      Id.SessionId.make("ses_supervisor"),
    ),
  );
  let e = await run(f.controller.start(issue.id, Id.SessionId.make("ses_supervisor")));
  const uid = randomUUID(),
    root = e.worktree_directory!,
    base = e.base_commit!;
  const assignment = {
    actor_uid: uid,
    session_id: e.apply_session_id!,
    prompt_id: e.prompt_id!,
    generation: e.control_generation,
    execution_id: e.execution_id,
    issue_id: e.issue_id,
  };
  e = await run(
    f.records.commitOwned(e, {
      sandbox_actor: { name: "owned", uid, template: "worker", generation: e.control_generation },
    }),
  );
  const { adoptCandidate } = await import("../../src/sandbox/adoption.ts");
  const { checkoutSource, sourceBundle, candidateBundle, temporaryGit, git } =
    await import("@abracode/agents/sandbox-git");
  const { readFile, writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const candidate = await temporaryGit(async (actor) => {
    await checkoutSource(actor, base, await sourceBundle(root, base));
    await writeFile(join(actor, "parser.txt"), "fixed\n");
    return { ...(await candidateBundle(actor, base)), assignment };
  });
  const adopt = (offered: unknown) =>
    run(adoptCandidate(f.records, e, assignment, () => Effect.succeed(offered)));
  await assert.rejects(adopt({ ...candidate, base: "f".repeat(40) }), /another base/);
  await assert.rejects(
    adopt({ ...candidate, assignment: { ...assignment, generation: 1 } }),
    /another base or assignment/,
  );
  const local = join(root, "source.txt"),
    original = await readFile(local);
  await writeFile(local, "in progress\n");
  await assert.rejects(adopt(candidate), /worktree changed/);
  assert.equal(await readFile(local, "utf8"), "in progress\n");
  assert.equal(await git(root, "rev-parse", "HEAD"), base);
  e = (await run(f.records.execution(issue.id)))!;
  assert.equal(e.sandbox_actor?.candidate?.head, candidate.head);
  await writeFile(local, original);
  const reserved = e;
  await run(
    f.records.commitOwned(e, {
      sandbox_actor: {
        ...e.sandbox_actor!,
        candidate: { ...e.sandbox_actor!.candidate!, scope: Id.Fingerprint.make("e".repeat(64)) },
      },
    }),
  );
  await assert.rejects(adopt(null), /no longer matches approval/);
  e = await run(f.records.commitOwned(e, { sandbox_actor: reserved.sandbox_actor }));
  await adopt(null);
  await adopt(null);
  assert.equal(await git(root, "rev-parse", "HEAD"), candidate.head);
  assert.equal(await readFile(join(root, "parser.txt"), "utf8"), "fixed\n");
});

test("a sandbox candidate can complete task checkboxes and cannot rewrite approved planning text", async () => {
  const { git, temporaryGit } = await import("@abracode/agents/sandbox-git");
  const { checkCandidatePlan } = await import("../../src/git/approved-artifacts.ts");
  const { mkdir, writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  await temporaryGit(async (root) => {
    const change = Id.ChangeName.make("parse");
    const folder = join(root, "openspec/changes", change);
    await mkdir(folder, { recursive: true });
    await git(root, "init", "-q");
    await git(root, "config", "user.name", "Fixture");
    await git(root, "config", "user.email", "fixture@localhost");
    const file = join(folder, "tasks.md");
    await writeFile(file, "- [ ] Parse decimals\n");
    await git(root, "add", ".");
    const plan = Id.GitTree.make(await git(root, "write-tree"));
    const candidate = async (text: string) => {
      await writeFile(file, text);
      await git(root, "add", ".");
      await git(root, "commit", "-m", "Proposed change");
      return Id.Commit.make(await git(root, "rev-parse", "HEAD"));
    };
    await checkCandidatePlan(root, plan, await candidate("- [x] Parse decimals\n"), change);
    await assert.rejects(
      checkCandidatePlan(
        root,
        plan,
        await candidate("- [x] Parse decimals\nAdditional evidence\n"),
        change,
      ),
      /approved planning/,
    );
  });
});
