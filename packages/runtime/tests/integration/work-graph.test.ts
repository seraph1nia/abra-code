import * as Id from "@abracode/contracts/identities";
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { Effect, Exit, Scope } from "effect";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { run } from "../effects.ts";
import { SqliteWorkGraph, openWorkGraph, type NewIssue } from "../../src/work/graph.ts";
import { ProcessRunner } from "../../src/process.ts";

import { workGraphAt, workDatabase as database } from "../helpers/work-database.ts";

const goal = (request_id: string, dependencies: string[] = []): NewIssue => ({
  repository_id: Id.RepositoryId.make("api"),
  title: request_id,
  description: `Goal: ${request_id}`,
  priority: 2,
  dependencies: dependencies.map((value) => Id.IssueId.make(value)),
  request_id: Id.RequestId.make(request_id),
});

test("completion aggregate uses closure events with inclusive/exclusive day boundaries", async (t) => {
  const { graph, path } = await database(t);
  const start = Id.Timestamp.make("2026-10-17T22:00:00.000Z");
  const end = Id.Timestamp.make("2026-10-18T22:00:00.000Z");
  const db = new DatabaseSync(path);
  try {
    const expected: Id.IssueId[] = [];
    for (const [request, at] of [
      ["before", "2026-10-17T21:59:59.999Z"],
      ["start", start],
      ["last", "2026-10-18T21:59:59.999Z"],
      ["next", end],
    ] as const) {
      const issue = await run(graph.create(goal(request)));
      const actor = Id.ExecutionId.make(`actor-${request}`);
      await run(graph.claim(issue.id, actor));
      await run(graph.close(issue.id, actor));
      db.prepare("UPDATE work_events SET at = ? WHERE issue_id = ? AND kind = 'closed'").run(
        at,
        issue.id,
      );
      if (["start", "last"].includes(request)) expected.push(issue.id);
    }
    assert.deepEqual(
      (await run(graph.completions(start, end))).map((row) => row.issue_id).sort(),
      expected.sort(),
    );
    assert.equal((await run(graph.list)).filter((i) => i.status === "closed").length, 4);
  } finally {
    db.close();
  }
});

test("durable dependency chain, ownership guards, idempotent transitions and history", async (t) => {
  const { graph } = await database(t);
  const a = await run(graph.create(goal("api")));
  const b = await run(
    graph.create({
      ...goal("frontend", [a.id]),
      repository_id: Id.RepositoryId.make("frontend"),
      priority: 0,
    }),
  );
  const c = await run(
    graph.create({ ...goal("worker", [b.id]), repository_id: Id.RepositoryId.make("worker") }),
  );
  assert.deepEqual(
    (await run(graph.ready)).map((i) => i.id),
    [a.id],
  );
  assert.equal(
    (await run(graph.explain)).blocked.find((i) => i.id === c.id)!.blocked_by[0].id,
    b.id,
  );
  await assert.rejects(run(graph.claim(b.id, Id.ExecutionId.make("actor-b"))), /dependencies/);
  await run(graph.claim(a.id, Id.ExecutionId.make("actor-a")));
  await run(graph.claim(a.id, Id.ExecutionId.make("actor-a")));
  for (const operation of [
    graph.claim(a.id, Id.ExecutionId.make("other")),
    graph.block(a.id, Id.ExecutionId.make("other"), "reason"),
    graph.resume(a.id, Id.ExecutionId.make("other")),
    graph.close(a.id, Id.ExecutionId.make("other")),
  ]) {
    await assert.rejects(run(operation), /owns issue/);
  }
  await run(graph.block(a.id, Id.ExecutionId.make("actor-a"), "Provider failed"));
  await run(graph.block(a.id, Id.ExecutionId.make("actor-a"), "Provider failed"));
  await assert.rejects(run(graph.claim(a.id, Id.ExecutionId.make("actor-a"))), /owns issue/);
  await assert.rejects(
    run(graph.close(a.id, Id.ExecutionId.make("actor-a"))),
    /Expected in_progress/,
  );
  await run(graph.resume(a.id, Id.ExecutionId.make("actor-a")));
  await run(graph.resume(a.id, Id.ExecutionId.make("actor-a")));
  await run(graph.close(a.id, Id.ExecutionId.make("actor-a")));
  await run(graph.close(a.id, Id.ExecutionId.make("actor-a")));
  await assert.rejects(run(graph.claim(a.id, Id.ExecutionId.make("other"))), /owns issue/);
  assert.deepEqual(
    (await run(graph.ready)).map((i) => i.id),
    [b.id],
  );
  assert.deepEqual(
    (await run(graph.history(a.id))).map((event) => event.kind),
    ["created", "claimed", "blocked", "in_progress", "closed"],
  );
  assert.equal((await run(graph.history(a.id)))[2].reason, "Provider failed");
});

test("creation survives reopen and response loss; failed transaction leaves no request behind", async (t) => {
  const { graph, path, scope } = await database(t);
  const first = await run(graph.create(goal("retry")));
  await run(graph.claim(first.id, Id.ExecutionId.make("owner")));
  await run(Scope.close(scope, Exit.void));
  await run(
    Effect.gen(function* () {
      const reopened = yield* SqliteWorkGraph.open(path);
      assert.equal((yield* reopened.create(goal("retry"))).id, first.id);
      assert.equal((yield* reopened.show(first.id)).assignee, "owner");
      assert.equal((yield* reopened.history(first.id)).length, 2);
    }),
  );
  await assert.rejects(
    run(
      Effect.gen(function* () {
        const reopened = yield* SqliteWorkGraph.open(path);
        yield* reopened.create({ ...goal("retry"), description: "Different goal" });
      }),
    ),
    /different goal/,
  );
  const db = new DatabaseSync(path);
  try {
    db.exec(
      "CREATE TRIGGER fail_event BEFORE INSERT ON work_events BEGIN SELECT RAISE(ABORT, 'Injected failure'); END",
    );
    await assert.rejects(
      run(
        Effect.gen(function* () {
          const reopened = yield* SqliteWorkGraph.open(path);
          yield* reopened.create(goal("rollback"));
        }),
      ),
      /Injected failure/,
    );
    db.exec("DROP TRIGGER fail_event");
  } finally {
    db.close();
  }
  await run(
    Effect.gen(function* () {
      const reopened = yield* SqliteWorkGraph.open(path);
      assert.equal((yield* reopened.list).length, 1);
      yield* reopened.create(goal("rollback"));
      assert.equal((yield* reopened.list).length, 2);
    }),
  );
});

test("independent processes cannot claim the same issue or duplicate a request", async (t) => {
  const { graph, path } = await database(t);
  const runner = new ProcessRunner();
  const execute = (operation: string) =>
    runner.run(
      Id.Executable.make(process.execPath),
      [
        "--import",
        "tsx",
        "--input-type=module",
        "-e",
        `
    import { Effect } from 'effect';
    import { SqliteWorkGraph } from ${JSON.stringify(resolve("packages/runtime/src/work/graph.ts"))};
    await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      const graph = yield* SqliteWorkGraph.open(${JSON.stringify(path)});
      ${operation}
    })));
  `,
      ],
      Id.AbsolutePath.make(resolve("packages/runtime")),
    );
  const created = await Promise.all(
    [1, 2].map(() =>
      run(execute(`console.log((yield* graph.create(${JSON.stringify(goal("competing"))})).id);`)),
    ),
  );
  assert.equal(created[0].trim(), created[1].trim());
  assert.equal((await run(graph.list)).length, 1);
  const attempts = await Promise.allSettled(
    [1, 2].map((actor) =>
      run(execute(`yield* graph.claim(${JSON.stringify(created[0].trim())}, 'actor-${actor}');`)),
    ),
  );
  assert.equal(attempts.filter((attempt) => attempt.status === "fulfilled").length, 1);
  assert.equal((await run(graph.show(Id.IssueId.make(created[0].trim())))).status, "in_progress");
});

test("invalid creation, missing dependencies and normalized retries do not change the graph", async (t) => {
  const { graph } = await database(t);
  for (const input of [
    goal("missing", ["absent"]),
    { ...goal("priority"), priority: 5 },
    { ...goal("title"), title: " " },
    { ...goal("description"), description: "" },
    (() => {
      const input = goal("repo");
      Reflect.set(input, "repository_id", "../escape");
      return input;
    })(),
  ]) {
    await assert.rejects(run(graph.create(input)));
  }
  assert.deepEqual(await run(graph.list), []);
  const a = await run(graph.create(goal("a")));
  const b = await run(graph.create(goal("b")));
  const first = await run(
    graph.create({ ...goal("normalized", [b.id, a.id, a.id]), title: " normalized " }),
  );
  assert.equal((await run(graph.create(goal("normalized", [a.id, b.id])))).id, first.id);
  assert.deepEqual(first.dependencies, [a.id, b.id].sort());
});

test("fresh work databases have the complete version-two schema and reject other formats intact", async (t) => {
  const { graph, path, scope } = await database(t);
  const issue = await run(graph.create(goal("preserved")));
  await run(Scope.close(scope, Exit.void));
  const db = new DatabaseSync(path);
  t.onTestFinished(() => db.close());
  assert.equal(db.prepare("PRAGMA user_version").get()?.user_version, 2);
  for (const table of [
    "issues",
    "work_events",
    "dependencies",
    "work_batches",
    "batch_items",
    "github_items",
    "github_scans",
    "github_links",
    "github_cooldowns",
    "thought_saves",
    "campaigns",
    "campaign_stages",
    "campaign_members",
    "campaign_checks",
    "campaign_events",
  ])
    assert.ok(
      db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table),
      table,
    );
  const opened = await run(
    Effect.flatMap(openWorkGraph({ work_database: path }), (work) => work.show(issue.id)),
  );
  assert.equal(opened.title, issue.title);
  for (const version of [0, 1, 2, 8, 10, 11, 12]) {
    db.exec(`PRAGMA application_id=0; PRAGMA user_version=${version}`);
    await assert.rejects(run(SqliteWorkGraph.open(path)), { code: "WORK_DATABASE_VERSION" });
    assert.equal(db.prepare("PRAGMA user_version").get()?.user_version, version);
    assert.equal(
      db.prepare("SELECT title FROM issues WHERE id=?").get(issue.id)?.title,
      issue.title,
    );
  }
});

test("version-one campaign upgrade preserves every ordinary receipt and rolls back a failed migration", async (t) => {
  const { graph, path, scope } = await database(t);
  const standalone = await run(graph.create(goal("before-campaigns")));
  const batch = await run(graph.createBatch(batchGoal()));
  await run(graph.claim(standalone.id, Id.ExecutionId.make("completed-owner")));
  await run(graph.close(standalone.id, Id.ExecutionId.make("completed-owner")));
  await run(Scope.close(scope, Exit.void));
  const db = new DatabaseSync(path);
  const snapshot = () =>
    ["issues", "dependencies", "work_events", "work_batches", "batch_items"].map((table) => [
      table,
      db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all(),
    ]);
  try {
    const before = snapshot();
    const application = db.prepare("PRAGMA application_id").get()!.application_id;
    // Reconstruct the exact preceding schema; this is a private test database.
    db.exec(
      "DROP TABLE campaign_events; DROP TABLE campaign_members; DROP TABLE campaign_checks; DROP TABLE campaign_stages; DROP TABLE campaigns; PRAGMA user_version=1",
    );
    db.exec("CREATE TABLE campaign_checks (unrelated TEXT)");
    await assert.rejects(run(SqliteWorkGraph.open(path)));
    assert.equal(db.prepare("PRAGMA user_version").get()!.user_version, 1);
    assert.equal(db.prepare("PRAGMA application_id").get()!.application_id, application);
    assert.deepEqual(snapshot(), before);
    for (const table of ["campaigns", "campaign_stages", "campaign_members"])
      assert.equal(db.prepare("SELECT name FROM sqlite_schema WHERE name=?").get(table), undefined);
    db.exec("DROP TABLE campaign_checks");
    await run(
      Effect.gen(function* () {
        const current = yield* SqliteWorkGraph.open(path);
        assert.equal((yield* current.show(standalone.id)).status, "closed");
        assert.deepEqual(
          JSON.parse(JSON.stringify((yield* current.createBatch(batchGoal())).tasks)),
          JSON.parse(JSON.stringify(batch.tasks)),
        );
        assert.equal((yield* current.create(goal("before-campaigns"))).id, standalone.id);
      }),
    );
    assert.equal(db.prepare("PRAGMA user_version").get()!.user_version, 2);
    assert.equal(db.prepare("PRAGMA application_id").get()!.application_id, application);
    assert.deepEqual(snapshot(), before);
    assert.equal(db.prepare("SELECT count(*) AS count FROM campaign_members").get()!.count, 0);
  } finally {
    db.close();
  }
});

test("workflow/scope/report identities are persisted and cannot rebind a request; legacy full-spec input retries compatibly", async (t) => {
  const { graph, path } = await database(t);
  const scope = {
    goal: "Investigate ownership",
    acceptance: ["Identify owners"],
    constraints: ["Read only"],
  };
  const input = { ...goal("research-policy"), workflow_policy: "research-only" as const, scope };
  const issue = await run(graph.create(input));
  assert.equal(issue.workflow_policy, "research-only");
  assert.deepEqual((await run(graph.show(issue.id))).scope, scope);
  await assert.rejects(
    run(graph.create({ ...input, workflow_policy: "lightweight-fix" })),
    /different goal/,
  );
  await assert.rejects(
    run(graph.create({ ...input, scope: { ...scope, goal: "Changed" } })),
    /different goal/,
  );
  const old = goal("legacy-identity");
  const legacy = await run(graph.create(old));
  const db = new DatabaseSync(path);
  const raw = JSON.stringify(old);
  db.prepare("UPDATE issues SET request_input = ? WHERE id = ?").run(raw, legacy.id);
  db.close();
  assert.equal((await run(graph.create(old))).id, legacy.id);
  assert.equal((await run(graph.show(legacy.id))).workflow_policy, "full-openspec");
});

const batchGoal = (request = "atomic-batch") => ({
  request_id: Id.RequestId.make(request),
  tasks: [
    {
      client_key: "a",
      repository_id: Id.RepositoryId.make("api"),
      title: "Dependent",
      description: "Implement dependent work",
      dependencies: [{ type: "local" as const, client_key: "A" }],
    },
    {
      client_key: "A",
      repository_id: Id.RepositoryId.make("frontend"),
      title: "Prerequisite",
      description: "Establish the prerequisite",
    },
  ],
});

test("atomic batches resolve forward references and retain the same receipt across reopen and conflicting single-item intake", async (t) => {
  const { graph, path, scope } = await database(t);
  const result = await run(graph.createBatch(batchGoal()));
  assert.deepEqual(
    result.tasks.map((t) => t.client_key),
    ["A", "a"],
  );
  assert.deepEqual(result.tasks[1].issue.dependencies, [result.tasks[0].issue.id]);
  for (const task of result.tasks)
    assert.equal((await run(graph.history(task.issue.id))).length, 1);
  const owner = Id.ExecutionId.make("batch-owner");
  await run(graph.claim(result.tasks[0].issue.id, owner));
  await assert.rejects(
    run(
      graph.create({
        ...goal(result.tasks[0].issue.request_id),
        title: "Conflicting batch adoption",
      }),
    ),
    { code: "REQUEST_REBIND" },
  );
  await run(Scope.close(scope, Exit.void));
  await run(
    Effect.gen(function* () {
      const reopened = yield* SqliteWorkGraph.open(path);
      const retry = yield* reopened.createBatch({
        ...batchGoal(),
        tasks: batchGoal().tasks.toReversed(),
      });
      assert.deepEqual(
        retry.tasks.map((t) => t.issue.id),
        result.tasks.map((t) => t.issue.id),
      );
      assert.equal(retry.tasks[0].issue.assignee, owner);
      for (const changed of [
        { ...batchGoal(), tasks: [batchGoal().tasks[1]] },
        {
          ...batchGoal(),
          tasks: batchGoal().tasks.map((t) => ({ ...t, description: "Changed goal" })),
        },
        { ...batchGoal(), tasks: batchGoal().tasks.map((t) => ({ ...t, dependencies: [] })) },
      ])
        yield* reopened.createBatch(changed).pipe(
          Effect.flip,
          Effect.tap((error) => Effect.sync(() => assert.equal(error.code, "REQUEST_REBIND"))),
        );
      assert.equal((yield* reopened.list).length, 2);
    }),
  );
});

test("invalid batch references, cycles and mid-transaction failures leave no receipt, issue or event", async (t) => {
  const { graph, path } = await database(t);
  const input = batchGoal();
  for (const tasks of [
    [{ ...input.tasks[0], dependencies: [{ type: "local" as const, client_key: "missing" }] }],
    [
      {
        ...input.tasks[0],
        dependencies: [{ type: "existing" as const, issue_id: Id.IssueId.make("missing") }],
      },
    ],
    [{ ...input.tasks[0], dependencies: [{ type: "local" as const, client_key: "a" }] }],
    [
      input.tasks[0],
      { ...input.tasks[1], dependencies: [{ type: "local" as const, client_key: "a" }] },
    ],
  ]) {
    await assert.rejects(run(graph.createBatch({ ...input, tasks })));
    assert.equal((await run(graph.list)).length, 0);
  }
  const db = new DatabaseSync(path);
  try {
    db.exec(
      "CREATE TRIGGER fail_batch_event BEFORE INSERT ON work_events WHEN (SELECT count(*) FROM work_events) = 1 BEGIN SELECT RAISE(ABORT, 'Injected second batch event failure'); END",
    );
    await assert.rejects(run(graph.createBatch(input)), /Injected second batch event failure/);
    for (const table of ["issues", "dependencies", "work_events", "work_batches", "batch_items"])
      assert.equal(db.prepare(`SELECT count(*) AS n FROM ${table}`).get()!.n, 0);
    db.exec("DROP TRIGGER fail_batch_event");
    assert.equal((await run(graph.createBatch(input))).tasks.length, 2);
    assert.equal(db.prepare("SELECT count(*) AS n FROM work_batches").get()!.n, 1);
  } finally {
    db.close();
  }
});

test("separate processes commit one batch and return identical local-key mappings", async (t) => {
  const { graph, path } = await database(t);
  const runner = new ProcessRunner();
  const source = `import { Effect } from 'effect'; import { SqliteWorkGraph } from ${JSON.stringify(resolve("packages/runtime/src/work/graph.ts"))}; const result=await Effect.runPromise(Effect.scoped(Effect.gen(function*(){const graph=yield* SqliteWorkGraph.open(${JSON.stringify(path)}); return yield* graph.createBatch(${JSON.stringify(batchGoal())});})));console.log(JSON.stringify(result.tasks.map(t=>[t.client_key,t.issue.id])));`;
  const call = () =>
    run(
      runner.run(
        Id.Executable.make(process.execPath),
        ["--import", "tsx", "--input-type=module", "-e", source],
        Id.AbsolutePath.make(resolve("packages/runtime")),
      ),
    );
  const [first, second] = await Promise.all([call(), call()]);
  assert.deepEqual(JSON.parse(first), JSON.parse(second));
  assert.equal((await run(graph.list)).length, 2);
  for (const issue of await run(graph.list))
    assert.equal((await run(graph.history(issue.id))).length, 1);
});

test("intake request identities cannot change between a batch and an ordinary issue", async (t) => {
  const { graph } = await database(t);
  await run(graph.create(goal("already-single")));
  await assert.rejects(run(graph.createBatch(batchGoal("already-single"))), {
    code: "REQUEST_REBIND",
  });
  await run(graph.createBatch(batchGoal("already-batch")));
  await assert.rejects(run(graph.create(goal("already-batch"))), { code: "REQUEST_REBIND" });
  assert.equal((await run(graph.list)).length, 3);
});

test("batch receipts keep original mapping while new task dispatch is durable and immutable", async (t) => {
  const { graph, path, scope } = await database(t);
  const old = await run(graph.createBatch(batchGoal()));
  await run(Scope.close(scope, Exit.void));
  const db = new DatabaseSync(path);
  const receipt = db.prepare("SELECT request_input FROM work_batches").get()!.request_input;
  db.close();
  await run(
    Effect.gen(function* () {
      const current = yield* SqliteWorkGraph.open(path);
      const retry = yield* current.createBatch(batchGoal());
      assert.deepEqual(
        retry.tasks.map((t) => t.issue.id),
        old.tasks.map((t) => t.issue.id),
      );
      const input = {
        ...goal("model-selection"),
        dispatch: {
          apply: {
            model: { providerID: Id.ProviderId.make("fixture"), id: Id.ModelId.make("selected") },
          },
        },
      };
      const created = yield* current.create(input);
      assert.equal((yield* current.show(created.id)).dispatch?.apply?.model?.id, "selected");
      assert.equal((yield* current.create(input)).id, created.id);
      yield* Effect.promise(() =>
        assert.rejects(
          run(
            current.create({
              ...input,
              dispatch: { apply: { profile: Id.DispatchProfileId.make("different") } },
            }),
          ),
          /different/,
        ),
      );
    }),
  );
  const verify = new DatabaseSync(path);
  try {
    assert.equal(verify.prepare("PRAGMA user_version").get()!.user_version, 2);
    assert.equal(
      verify.prepare("SELECT request_input FROM work_batches").get()!.request_input,
      receipt,
    );
  } finally {
    verify.close();
  }
});

test("saved request bytes remain stable while new schema/approval choices survive lost responses", async (t) => {
  const { graph, path, scope } = await database(t);
  const old = await run(graph.create(goal("old-schema-request")));
  const oldBatch = await run(graph.createBatch(batchGoal()));
  await run(Scope.close(scope, Exit.void));
  const db = new DatabaseSync(path);
  const original = db
    .prepare("SELECT request_input FROM issues WHERE id = ?")
    .get(old.id)!.request_input;
  const originalBatch = db.prepare("SELECT request_input FROM work_batches").get()!.request_input;
  db.close();
  const single = {
    ...goal("selected-schema"),
    openspec_schema: Id.SpecSchemaName.make("spec-driven"),
    require_plan_approval: true as const,
  };
  const selectedBatch = {
    ...batchGoal("schema-batch"),
    tasks: batchGoal("schema-batch").tasks.map((task) => ({
      ...task,
      openspec_schema: Id.SpecSchemaName.make("abra-compact-v1"),
      require_plan_approval: true as const,
    })),
  };
  let singleId: Id.IssueId;
  let mapping: readonly string[];
  await run(
    Effect.gen(function* () {
      const current = yield* SqliteWorkGraph.open(path);
      assert.equal((yield* current.create(goal("old-schema-request"))).id, old.id);
      assert.deepEqual(
        (yield* current.createBatch(batchGoal())).tasks.map((t) => t.issue.id),
        oldBatch.tasks.map((t) => t.issue.id),
      );
      singleId = (yield* current.create(single)).id;
      mapping = (yield* current.createBatch(selectedBatch)).tasks.map((t) => t.issue.id);
    }),
  );
  await run(
    Effect.gen(function* () {
      const current = yield* SqliteWorkGraph.open(path);
      const retry = yield* current.create(single);
      assert.equal(retry.id, singleId);
      assert.equal(retry.require_plan_approval, true);
      assert.equal(retry.openspec_schema, "spec-driven");
      const batchRetry = yield* current.createBatch(selectedBatch);
      assert.deepEqual(
        batchRetry.tasks.map((t) => t.issue.id),
        mapping,
      );
      assert.ok(
        batchRetry.tasks.every(
          (t) =>
            t.issue.require_plan_approval === true && t.issue.openspec_schema === "abra-compact-v1",
        ),
      );
      yield* Effect.promise(() =>
        assert.rejects(
          run(current.create({ ...single, require_plan_approval: undefined })),
          /different/,
        ),
      );
      yield* Effect.promise(() =>
        assert.rejects(
          run(
            current.createBatch({
              ...selectedBatch,
              tasks: selectedBatch.tasks.map((t) => ({
                ...t,
                openspec_schema: Id.SpecSchemaName.make("spec-driven"),
              })),
            }),
          ),
          /different|changed/,
        ),
      );
    }),
  );
  const verify = new DatabaseSync(path);
  try {
    assert.equal(verify.prepare("PRAGMA user_version").get()!.user_version, 2);
    assert.equal(
      verify.prepare("SELECT request_input FROM issues WHERE id = ?").get(old.id)!.request_input,
      original,
    );
    assert.equal(
      verify
        .prepare("SELECT request_input FROM work_batches WHERE request_id = ?")
        .get(batchGoal().request_id)!.request_input,
      originalBatch,
    );
  } finally {
    verify.close();
  }
});

test("batch integrity is checked on reopen and after peer commits, and reused only after commit", async (t) => {
  const { graph, path } = await database(t);
  const parent = await run(graph.create(goal("parent")));
  const child = await run(graph.create({ ...goal("child"), dependencies: [parent.id] }));
  for (let i = 0; i < 1000; i++)
    await run(graph.create({ ...goal(`history-${i}`), dependencies: [parent.id] }));
  const peer = new DatabaseSync(path);
  t.onTestFinished(() => peer.close());
  const add = peer.prepare("INSERT INTO dependencies VALUES (?,?)");
  const attempt = batchGoal("revalidate");
  const { graph: reopened } = await workGraphAt(t, path);
  let cold = 0;
  const validate = reopened["batchesRepo"].validateHistoricalEdges.bind(reopened["batchesRepo"]);
  reopened["batchesRepo"].validateHistoricalEdges = () => {
    cold++;
    return validate();
  };
  peer.exec(
    "CREATE TRIGGER fail_insert BEFORE INSERT ON batch_items BEGIN SELECT RAISE(ABORT, 'interrupted'); END",
  );
  await assert.rejects(run(reopened.createBatch(attempt)), /interrupted/);
  await assert.rejects(run(reopened.createBatch(attempt)), /interrupted/);
  assert.equal(cold, 2);
  peer.exec("DROP TRIGGER fail_insert");
  const receipt = await run(reopened.createBatch(attempt));
  assert.equal(cold, 3);
  let issueRows = 0;
  const hydrate = reopened["queries"].hydrate.bind(reopened["queries"]);
  reopened["queries"].hydrate = (rows, links) => {
    issueRows += rows.length;
    return hydrate(rows, links);
  };
  await run(reopened.createBatch({ ...batchGoal("warm"), tasks: [batchGoal().tasks[1]!] }));
  assert.equal(cold, 3);
  assert.equal(issueRows, 0);
  for (const [target, code] of [
    [child.id, "BATCH_CYCLE"],
    ["absent", "ISSUE_MISSING"],
  ] as const) {
    peer.exec("PRAGMA foreign_keys=OFF");
    add.run(parent.id, target);
    for (const connection of [reopened, (await workGraphAt(t, path)).graph])
      await assert.rejects(run(connection.createBatch(batchGoal("rejected"))), { code });
    assert.equal(
      peer.prepare("SELECT count(*) AS n FROM work_batches WHERE request_id=?").get("rejected")!.n,
      0,
    );
    peer
      .prepare("DELETE FROM dependencies WHERE issue_id=? AND dependency_id=?")
      .run(parent.id, target);
  }
  assert.deepEqual(
    (await run(reopened.createBatch(attempt))).tasks.map((t) => [t.client_key, t.issue.id]),
    receipt.tasks.map((t) => [t.client_key, t.issue.id]),
  );
});

test("memo work lookup keeps both accepted wordings and excludes foreign notebooks and accounts", async (t) => {
  const { graph } = await database(t);
  const reference = {
    instance: "https://memos.test",
    account: "users/me",
    name: "memos/design",
    wording_hash: "a".repeat(64),
  };
  for (const [key, ref] of [
    ["v1", reference],
    ["v2", { ...reference, wording_hash: "b".repeat(64) }],
    ["other-account", { ...reference, account: "users/other" }],
    ["other-instance", { ...reference, instance: "https://other.test" }],
  ] as const)
    await run(graph.create({ ...goal(key), thought_source: { reference: ref, excerpt: key } }));
  const result = await run(graph.thoughtWork(reference));
  assert.deepEqual(result.entries.map((row) => row.wording_hash).sort(), [
    "a".repeat(64),
    "b".repeat(64),
  ]);
  assert.equal((await run(graph.thoughtWork({ ...reference, offset: 2 }))).entries.length, 0);
});
