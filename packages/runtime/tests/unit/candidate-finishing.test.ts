import { axFixtureEnvironment, axFixtureTask } from "../helpers/ax-fixture.ts";
import { verifiedEvidence } from "../../src/workflow/evidence.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { Effect } from "effect";
import * as Id from "@abracode/contracts/identities";
import { git, temporaryGit } from "@abracode/agents/git-transfer";
import { candidateRef, candidateFingerprint, submittedContent } from "../../src/sandbox/objects.ts";
import { Git } from "../../src/git/repository.ts";
import { ProcessRunner } from "../../src/process.ts";
import { Finalization } from "../../src/workflow/finishing/pipeline.ts";
import { Finishing } from "../../src/workflow/finishing/preparation.ts";
import { CrewError, type Execution, type Project } from "../../src/domain.ts";
import { scopeIdentity } from "../../src/work/scope.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { run } from "../effects.ts";
import { Corrections } from "../../src/workflow/corrections.ts";
import { CodingChecks } from "../../src/workflow/checks.ts";
import { captureConfiguration } from "../../src/config/snapshot.ts";
import { fixtureConfig } from "../fixtures.ts";
import { reportDelivery } from "../../src/sandbox/report-receipts.ts";
import { Agent } from "@opencode/schema/agent";
import { CodingWorkspace } from "../../src/sandbox/coding-workspace.ts";
import { inspectWorkspace } from "@abracode/agents/sandbox-git";
import type { OpenCodeClient } from "@opencode/client/effect";

function signal() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function fixture(root: string) {
  await git(root, "init", "-q");
  await writeFile(join(root, "source.txt"), "Candidate\n");
  await git(root, "add", ".");
  await git(
    root,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@localhost",
    "commit",
    "-qm",
    "Candidate",
  );
  const head = Id.Commit.make(await git(root, "rev-parse", "HEAD")),
    tree = Id.GitTree.make(await git(root, "rev-parse", "HEAD^{tree}"));
  const writer = Id.SessionId.make("ses_writer"),
    reviewer = Id.SessionId.make("ses_reviewer"),
    fingerprint = candidateFingerprint(head);
  const contract = { goal: "Fix", acceptance: ["Works"], constraints: [] },
    scope = {
      schema_version: 1 as const,
      revision: 1,
      contract,
      fingerprint: scopeIdentity(1, contract),
    };
  const f = await retainedExecution({
    workflow_policy: "lightweight-fix",
    current_phase: "verifying",
    control_generation: 4,
    object_directory: Id.AbsolutePath.make(root),
    base_commit: head,
    target_branch: Id.BranchName.make("main"),
    scope,
    plan_fingerprint: scope.fingerprint,
    review_session_id: reviewer,
  });
  const assignment = {
    browser_layout: "external-v1" as const,
    issue_id: f.execution.issue_id,
    execution_id: f.execution.execution_id,
    generation: 1,
    session_id: writer,
    prompt_id: Id.MessageId.make("msg_producer"),
    actor_uid: Id.ActorUid.make(randomUUID()),
    role: "apply" as const,
  };
  const review = {
    ...assignment,
    generation: 4,
    session_id: reviewer,
    prompt_id: Id.MessageId.make("msg_reviewer"),
    actor_uid: Id.ActorUid.make(randomUUID()),
    role: "review" as const,
  };
  const route = {
    assignment: review,
    name: "review",
    profile_uid: Id.AxProfileUid.make(randomUUID()),
    ax: axFixtureTask().ax,
    environment: axFixtureEnvironment,
  };
  await git(root, "update-ref", candidateRef(writer), head);
  const commands = [[Id.Executable.make("node"), "--check", "source.js"]];
  const operation = {
    id: Id.OperationId.make("finish-one"),
    generation: 4,
    fingerprint: Id.Fingerprint.make("a".repeat(64)),
    action: Id.OperationAction.make("advance"),
    status: "running" as const,
    expected: "Finish",
    started_at: 0,
  };
  const e: Execution = {
    ...f.execution,
    current_phase: "archiving",
    object_directory: Id.AbsolutePath.make(root),
    base_commit: head,
    target_branch: Id.BranchName.make("main"),
    plan_fingerprint: scope.fingerprint,
    operation,
    intent: { title: "Fixture", description: "Fixture" },
    sandbox_actor: {
      current: route,
      earlier: [],
      candidate: { assignment, head, base: head, scope: scope.fingerprint },
    },
    sandbox_checks: {
      head,
      actor_uid: assignment.actor_uid,
      actor: { ...axFixtureTask("verifier"), uid: assignment.actor_uid },
      retired: true,
      results: [
        {
          index: 0,
          command: "node --check source.js",
          exit: 0,
          output: "",
          timed_out: false,
          overflow: false,
          mutated: false,
        },
      ],
    },
    verification_receipt: { fingerprint, commands, at: Id.timestampAt(0) },
    review_receipt: {
      fingerprint,
      head,
      passed: true,
      session_id: reviewer,
      actor_uid: review.actor_uid,
      findings: "Pass",
    },
    archived_tree: tree,
    delivered_commit: head,
    finishing: {
      schema_version: 1,
      publication: {
        schema_version: 1,
        generation: 4,
        operation_id: operation.id,
        verification: fingerprint,
        review: fingerprint,
        review_session: reviewer,
        archived_tree: tree,
        commit: head,
        at: Id.timestampAt(0),
      },
    },
  };
  const nativeGit = new Git(new ProcessRunner());
  nativeGit.validate = () => Effect.undefined;
  const effects: string[] = [];
  const finishing = new Finishing({
    git: nativeGit,
    sessions: { idle: () => Effect.void },
    obligations: { recheck: (e: Execution) => Effect.succeed({ execution: e, blocked: false }) },
  } as never);
  const c = {
    git: nativeGit,
    finishing,
    sessions: { idle: () => Effect.void },
    transitions: {
      move: (e: Execution, phase: Execution["current_phase"]) =>
        Effect.sync(() => {
          effects.push("transition");
          return { ...e, current_phase: phase };
        }),
    },
    records: {
      saveFinishing: (e: Execution) => Effect.succeed(e),
      saveOwned: (e: Execution) => Effect.succeed(e),
      ownedSnapshot: (e: Execution) => Effect.succeed(e),
    },
    delivery: {
      deliver: () =>
        Effect.sync(() => {
          effects.push("publish");
          return { commit: head };
        }),
      inspect: () => Effect.succeed({ state: "OPEN" }),
      merge: () =>
        Effect.sync(() => {
          effects.push("merge");
          return { category: "waiting" };
        }),
    },
  };
  const finalization = new Finalization(c as never);
  return {
    ...f,
    e: await run(verifiedEvidence(e)),
    head,
    tree,
    nativeGit,
    effects,
    finishing,
    finalization,
    c,
    project: { id: e.repository_id, delivery: "github-pr" } as Project,
  };
}

test("ordinary verification waits for campaign command custody and resumes without failing the issue", async () => {
  await temporaryGit(async (root) => {
    const f = await fixture(root);
    const config = await run(fixtureConfig(Id.AbsolutePath.make(root)));
    const {
      verification_receipt: _verification,
      review_receipt: _review,
      sandbox_checks: _checks,
      ...prior
    } = f.e;
    const e: Execution = {
      ...prior,
      current_phase: "verifying",
      configuration_snapshot: {
        definitions: {},
        ...captureConfiguration(config),
        sandbox: axFixtureEnvironment,
        sandbox_checks: [[Id.Executable.make("node"), "--check", "source.js"]],
      },
    };
    await run(f.records.store.set(Id.StorageKey.make(`execution/${e.issue_id}`), e));
    const marker = {
      kind: "campaign-check" as const,
      operation_id: Id.OperationId.make("independent-command"),
      campaign_id: Id.CampaignId.make("mission-fixture"),
      input_hash: Id.ContentHash.make("a".repeat(64)),
      name: "abra-independent",
      repositories: [e.repository_id, Id.RepositoryId.make("sdk")],
    };
    await run(f.records.reserveCampaignCommand(marker));
    let commands = 0,
      reviews = 0;
    const checks = new CodingChecks(
      f.records,
      f.nativeGit,
      {} as never,
      {
        launch: (current: Execution) => {
          reviews++;
          return Effect.succeed(current);
        },
      } as never,
      f.records.coordination,
      {} as never,
      { assertPlan: (current: Execution) => Effect.succeed(current) } as never,
      {
        verify: (current: Execution) => {
          commands++;
          return Effect.succeed({ ...current, sandbox_checks: f.e.sandbox_checks });
        },
      } as never,
    );
    const waiting = await run(checks.verify(e, f.project));
    assert.equal(waiting.current_phase, "verifying");
    assert.match(waiting.capacity_wait!.reasons[0]!, /Independent command capacity/);
    assert.equal(waiting.verification_receipt, undefined);
    assert.equal(commands, 0);
    assert.equal(reviews, 0);
    await run(f.records.releaseCampaignCommand(marker));
    const verified = await run(checks.verify(waiting, f.project));
    assert.ok(verified.verification_receipt);
    assert.equal(commands, 1);
    assert.equal(reviews, 1);
  });
});

const mismatches: [string, (e: Execution) => Execution][] = [
  [
    "candidate scope",
    (e) => ({
      ...e,
      sandbox_actor: {
        ...e.sandbox_actor!,
        candidate: { ...e.sandbox_actor!.candidate!, scope: Id.Fingerprint.make("f".repeat(64)) },
      },
    }),
  ],
  [
    "candidate head",
    (e) => ({
      ...e,
      sandbox_actor: {
        ...e.sandbox_actor!,
        candidate: { ...e.sandbox_actor!.candidate!, head: Id.Commit.make("f".repeat(40)) },
      },
    }),
  ],
  [
    "check head",
    (e) => ({
      ...e,
      sandbox_checks: { ...e.sandbox_checks!, head: Id.Commit.make("f".repeat(40)) },
    }),
  ],
  [
    "verification commands rebound",
    (e) => ({ ...e, verification_receipt: { ...e.verification_receipt!, commands: [] } }),
  ],
  ["check incomplete", (e) => ({ ...e, sandbox_checks: { ...e.sandbox_checks!, results: [] } })],
  [
    "check unsuccessful",
    (e) => ({
      ...e,
      sandbox_checks: {
        ...e.sandbox_checks!,
        results: [{ ...e.sandbox_checks!.results[0], exit: 1 }],
      },
    }),
  ],
  [
    "check timed out",
    (e) => ({
      ...e,
      sandbox_checks: {
        ...e.sandbox_checks!,
        results: [{ ...e.sandbox_checks!.results[0], timed_out: true }],
      },
    }),
  ],
  [
    "check mutated",
    (e) => ({
      ...e,
      sandbox_checks: {
        ...e.sandbox_checks!,
        results: [{ ...e.sandbox_checks!.results[0], mutated: true }],
      },
    }),
  ],
  [
    "check output overflow",
    (e) => ({
      ...e,
      sandbox_checks: {
        ...e.sandbox_checks!,
        results: [{ ...e.sandbox_checks!.results[0], overflow: true }],
      },
    }),
  ],
  [
    "check command rebound",
    (e) => ({
      ...e,
      sandbox_checks: {
        ...e.sandbox_checks!,
        results: [{ ...e.sandbox_checks!.results[0], command: "foreign check" }],
      },
    }),
  ],
  [
    "verifier not retired",
    (e) => ({ ...e, sandbox_checks: { ...e.sandbox_checks!, retired: false } }),
  ],
  [
    "Review head",
    (e) => ({
      ...e,
      review_receipt: { ...e.review_receipt!, head: Id.Commit.make("f".repeat(40)) },
    }),
  ],
  [
    "Review fingerprint",
    (e) => ({
      ...e,
      review_receipt: { ...e.review_receipt!, fingerprint: Id.Fingerprint.make("f".repeat(64)) },
    }),
  ],
  [
    "Review session",
    (e) => ({
      ...e,
      review_receipt: { ...e.review_receipt!, session_id: Id.SessionId.make("ses_foreign") },
    }),
  ],
  ["Review failed", (e) => ({ ...e, review_receipt: { ...e.review_receipt!, passed: false } })],
  [
    "verification fingerprint",
    (e) => ({
      ...e,
      verification_receipt: {
        ...e.verification_receipt!,
        fingerprint: Id.Fingerprint.make("f".repeat(64)),
      },
    }),
  ],
];

test("archive, publication and merge preflight refuse independently mismatching candidate evidence", async () => {
  await temporaryGit(async (root) => {
    const f = await fixture(root);
    const archive = new Finalization(f.c as never);
    archive.deliver = (e) => Effect.succeed(e);
    for (const [name, change] of mismatches) {
      const e = change(f.e);
      for (const [stage, action] of [
        [
          "archive",
          () =>
            verifiedEvidence(e).pipe(
              Effect.flatMap((verified) => archive.archive(verified, f.project)),
            ),
        ],
        ["publish", () => f.finalization.deliver(e, f.project)],
        ["merge", () => f.finishing.preflight(e, f.project)],
      ] as const) {
        f.effects.length = 0;
        await assert.rejects(run<unknown, CrewError>(action()), `${stage} accepted ${name}`);
        assert.deepEqual(f.effects, [], `${stage} changed state for ${name}`);
      }
    }
  });
});

test("valid historical producer content passes fresh gates while stage-specific bindings remain required", async () => {
  await temporaryGit(async (root) => {
    const f = await fixture(root);
    assert.equal((await run(f.finishing.preflight(f.e, f.project))).ready, true);
    const archive = new Finalization(f.c as never);
    archive.deliver = (e) => Effect.succeed(e);
    await run(archive.archive(f.e, f.project));
    assert.deepEqual(f.effects, ["transition"]);
    for (const patch of [
      { archived_tree: Id.GitTree.make("f".repeat(40)) },
      { delivered_commit: Id.Commit.make("f".repeat(40)) },
      {
        finishing: {
          ...f.e.finishing!,
          publication: {
            ...f.e.finishing!.publication!,
            review_session: Id.SessionId.make("ses_foreign"),
          },
        },
      },
      {
        finishing: {
          ...f.e.finishing!,
          publication: {
            ...f.e.finishing!.publication!,
            archived_tree: Id.GitTree.make("f".repeat(40)),
          },
        },
      },
    ])
      await assert.rejects(run(f.finishing.preflight({ ...f.e, ...patch }, f.project)));
    await assert.rejects(
      run(
        f.finalization.deliver(
          { ...f.e, archived_tree: Id.GitTree.make("f".repeat(40)) },
          f.project,
        ),
      ),
    );
    // An earlier successful observation cannot hide a replaced Git ref.
    await writeFile(join(root, "source.txt"), "Changed\n");
    await git(root, "add", ".");
    await git(
      root,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@localhost",
      "commit",
      "-qm",
      "Changed",
    );
    await git(
      root,
      "update-ref",
      candidateRef(f.e.sandbox_actor!.candidate!.assignment.session_id),
      "HEAD",
    );
    await assert.rejects(run(f.finishing.preflight(f.e, f.project)), /different head/);
  });
});

test("consistent content retains specification, human merge and current operation gates", async () => {
  await temporaryGit(async (root) => {
    const f = await fixture(root);
    await assert.rejects(
      run(f.finalization.archive({ ...f.e, workflow_policy: "full-openspec" }, f.project)),
      /specification verification/,
    );
    const delivered = {
      ...f.e,
      current_phase: "awaiting_merge" as const,
      object_directory: Id.AbsolutePath.make(root),
      base_commit: f.head,
      target_branch: Id.BranchName.make("main"),
      delivered_commit: f.head,
    };
    await assert.rejects(run(f.finalization.finish(delivered, f.project)), /Human authorization/);
    assert.deepEqual(f.effects, []);
    const approved = {
      ...delivered,
      approval_receipts: [
        {
          kind: "merge" as const,
          fingerprint: f.head,
          session_id: Id.SessionId.make("ses_supervisor"),
          form_id: Id.FormId.make("frm_merge"),
          authorized_at: Id.timestampAt(1),
        },
      ],
    };
    const deps = {
      ...f.c,
      feedback: { clearance: (e: Execution) => Effect.succeed({ execution: e }) },
      records: {
        ...f.c.records,
        ownedSnapshot: () =>
          Effect.fail(new CrewError("STALE_OPERATION", "Owned aggregate update was superseded")),
      },
    };
    await assert.rejects(
      run(new Finalization(deps as never).finish(approved, f.project)),
      /superseded/,
    );
    assert.deepEqual(f.effects, []);
  });
});

test("correction retains separate scope authority and budget before a fresh turn", async () => {
  await temporaryGit(async (root) => {
    const f = await fixture(root);
    const initial = {
      ...f.e,
      current_phase: "verifying" as const,
      object_directory: Id.AbsolutePath.make(root),
      base_commit: f.head,
      target_branch: Id.BranchName.make("main"),
      plan_fingerprint: f.e.scope!.fingerprint,
      effective_policy: { ...f.e.effective_policy, repair_rounds: 1 },
    };
    await run(f.records.store.set(Id.StorageKey.make(`execution/${initial.issue_id}`), initial));
    const corrections = new Corrections(f.records, f.nativeGit, {
      supervision_mode: "automatic",
    } as never);
    const changed = await run(
      corrections.prepare(
        initial,
        "review",
        [Id.FindingId.make("finding-scope")],
        "Expand scope",
        "scope_change",
      ),
    );
    assert.equal(changed.role, undefined);
    assert.equal(changed.execution.rounds, undefined);
    assert.equal(changed.execution.decisions!.length, 1);
    const allowed = await run(
      corrections.prepare(
        changed.execution,
        "review",
        [Id.FindingId.make("finding-fix")],
        "Fix in scope",
        "in_scope",
      ),
    );
    assert.equal(allowed.role, "apply");
    assert.equal(allowed.execution.rounds!.length, 1);
    const exhausted = await run(
      corrections.prepare(
        allowed.execution,
        "check",
        [Id.FindingId.make("finding-next")],
        "Another fix",
        "in_scope",
      ),
    );
    assert.equal(exhausted.role, undefined);
    assert.equal(exhausted.execution.rounds!.length, 1);
    assert.match(exhausted.execution.decisions!.at(-1)!.question, /budget exhausted/);
  });
});

test("independent Review commits its delivery receipt once and rejects a stale asynchronous report", async () => {
  await temporaryGit(async (root) => {
    const f = await fixture(root);
    const assignment = f.e.sandbox_actor!.current.assignment;
    const screenshot = {
      kind: "screenshot" as const,
      request_id: Id.RequestId.make("current-screen"),
      session_id: assignment.session_id,
      issue_id: f.e.issue_id,
      generation: f.e.control_generation,
      description: "Reviewed result",
      at: Id.timestampAt(0),
      path: Id.RelativePath.make("current.png"),
      hash: Id.ContentHash.make("a".repeat(64)),
      bytes: 64,
      width: 1,
      height: 1,
    };
    const selection = {
      repository_id: f.e.repository_id,
      request_id: screenshot.request_id,
      hash: screenshot.hash,
      caption: "Result after the change",
    };
    const e = {
      worker_evidence: [screenshot],
      ...f.e,
      current_phase: "verifying" as const,
      active_role: "review" as const,
      prompt_id: assignment.prompt_id,
      worker_context_id: assignment.prompt_id,
    };
    await run(f.records.store.set(Id.StorageKey.make(`execution/${e.issue_id}`), e));
    let unavailable = false;
    let inspections = 0;
    const workspace = new CodingWorkspace(
      f.records,
      {
        route: () => Effect.succeed(e.sandbox_actor!.current),
        withClient: (
          _route: unknown,
          use: (client: OpenCodeClient) => Effect.Effect<unknown, CrewError>,
        ) =>
          use({
            rpc: () => ({
              workspace: (input: { base: string; expected?: string; check_index?: true }) =>
                Effect.suspend(() => {
                  inspections++;
                  return unavailable
                    ? Effect.fail(new CrewError("WORKSPACE_UNAVAILABLE", "Actor unavailable"))
                    : Effect.tryPromise({
                        try: () =>
                          inspectWorkspace(root, input.base, input.expected, input.check_index),
                        catch: CrewError.from,
                      });
                }),
            }),
          } as unknown as OpenCodeClient),
      } as never,
      {} as never,
    );
    const checks = new CodingChecks(
      f.records,
      f.nativeGit,
      {} as never,
      {} as never,
      f.records.coordination,
      {
        get: () => f.records.execution(e.issue_id).pipe(Effect.map((e) => e!)),
        capturedWorkerPrompt: () => Effect.succeed({ environment: { tools: [] } }),
      } as never,
      {} as never,
      { assertClean: workspace.assertClean } as never,
    );
    const delivery = reportDelivery({
      assignment,
      message_id: Id.MessageId.make("msg_report"),
      call_id: "review-one",
      agent: Agent.ID.make("abra-review"),
      tool: "review_report",
      input: { passed: true, findings: "Pass", scope_status: "in_scope", pr_screenshot: selection },
    });
    await writeFile(join(root, "source.txt"), "Changed\n");
    await assert.rejects(
      run(checks.reviewReport(assignment.session_id, true, "Dirty", "in_scope")),
      /HEAD, index or source/,
    );
    await git(root, "add", "source.txt");
    await writeFile(join(root, "source.txt"), "Candidate\n");
    await assert.rejects(
      run(checks.reviewReport(assignment.session_id, false, "Staged only", "in_scope")),
      /HEAD, index or source/,
    );
    assert.equal((await run(f.records.execution(e.issue_id)))!.revision, e.revision);
    await git(root, "reset", "--", "source.txt");
    for (const invalid of [
      { ...selection, repository_id: Id.RepositoryId.make("foreign") },
      { ...selection, hash: Id.ContentHash.make("b".repeat(64)) },
    ]) {
      await assert.rejects(
        run(
          checks.reviewReport(
            assignment.session_id,
            true,
            "Pass",
            "in_scope",
            undefined,
            undefined,
            undefined,
            invalid,
          ),
        ),
        /retained PNG/,
      );
    }
    inspections = 0;
    const first = await run(
      checks.reviewReport(
        assignment.session_id,
        true,
        "Pass",
        "in_scope",
        undefined,
        undefined,
        delivery,
        selection,
      ),
    );
    unavailable = true;
    const replay = await run(
      checks.reviewReport(
        assignment.session_id,
        true,
        "Pass",
        "in_scope",
        undefined,
        undefined,
        delivery,
        selection,
      ),
    );
    assert.deepEqual(first.review_receipt?.pr_screenshot, selection);
    assert.equal(replay.revision, first.revision);
    assert.equal(inspections, 1);
    assert.equal(replay.sandbox_actor!.receipts!.length, 1);
    await assert.rejects(
      run(checks.reviewReport(assignment.session_id, false, "Unavailable", "in_scope")),
      /Actor unavailable/,
    );
    assert.equal((await run(f.records.execution(e.issue_id)))!.review_receipt!.findings, "Pass");
    unavailable = false;
    const entered = signal(),
      release = signal();
    const runGit = f.nativeGit.run.bind(f.nativeGit);
    let delayed = false;
    f.nativeGit.run = (...args) =>
      runGit(...args).pipe(
        Effect.tap(() => {
          if (delayed) return Effect.void;
          delayed = true;
          return Effect.promise(async () => {
            entered.resolve();
            await release.promise;
          });
        }),
      );
    const pending = run(
      checks.reviewReport(assignment.session_id, true, "Late update", "in_scope"),
    );
    await entered.promise;
    try {
      await run(f.records.commitOwned(first, { stop_status: "requested" }));
    } finally {
      release.resolve();
    }
    await assert.rejects(pending, /current assigned Review/);
    assert.equal((await run(f.records.execution(e.issue_id)))!.review_receipt!.findings, "Pass");
  });
});

test("candidate evidence decodes commit and tree output before comparison", async () => {
  await temporaryGit(async (root) => {
    const f = await fixture(root);
    let commit = "invalid";
    let tree = "invalid";
    let failure: CrewError | undefined;
    const calls: string[][] = [];
    const reader = new Git({
      run: (_bin, args) => {
        calls.push(args);
        if (failure) return Effect.fail(failure);
        return Effect.succeed(args.at(-1)?.endsWith("^{commit}") ? commit : tree);
      },
    });
    const read = (e = f.e) => submittedContent(reader, e);
    assert.equal((await run(Effect.flip(read()))).code, "INVALID_DATA");
    commit = f.head;
    assert.equal((await run(Effect.flip(read()))).code, "INVALID_DATA");
    tree = f.tree;
    assert.equal((await run(read())).tree, tree);
    for (const length of [40, 64]) {
      commit = "a".repeat(length);
      tree = "b".repeat(length);
      const e: Execution = {
        ...f.e,
        sandbox_actor: {
          ...f.e.sandbox_actor!,
          candidate: { ...f.e.sandbox_actor!.candidate!, head: Id.Commit.make(commit) },
        },
      };
      assert.deepEqual(await run(read(e)), {
        head: commit,
        tree,
        fingerprint: candidateFingerprint(Id.Commit.make(commit)),
      });
    }
    assert.equal((await run(Effect.flip(read()))).code, "SANDBOX_CANDIDATE");
    failure = new CrewError("GIT_COMMAND", "lookup failed");
    assert.equal(await run(Effect.flip(read())), failure);
    assert.ok(calls.every((args) => args.includes("--end-of-options")));
  });
});

test("dependent merge rechecks campaign preservation, source and oracle clearance before invoking the forge", async () => {
  await temporaryGit(async (root) => {
    const f = await fixture(root);
    for (const reason of [
      "Predecessor preservation changed",
      "Exact source vector changed",
      "Oracle digest changed",
    ]) {
      let observed = 0;
      const finalization = new Finalization({
        ...f.c,
        campaigns: {
          beforePublication: () => {
            observed++;
            return Effect.fail(new CrewError("CAMPAIGN_STALE", reason));
          },
        },
        feedback: { clearance: (e: Execution) => Effect.succeed({ execution: e, assessment: {} }) },
      } as never);
      await assert.rejects(
        run(
          finalization.finish(
            {
              ...f.e,
              current_phase: "awaiting_merge",
              delivered_commit: f.head,
              merge_approval_required: false,
            },
            f.project,
          ),
        ),
        { code: "CAMPAIGN_STALE" },
      );
      assert.equal(observed, 1);
      assert.ok(!f.effects.includes("merge") && !f.effects.includes("publish"));
      assert.ok(f.e.review_receipt?.passed);
    }
  });
});
