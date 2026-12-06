import { test, vi } from "vite-plus/test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { RequestId, RepositoryId, SessionId } from "@abracode/contracts/identities";
import { workDatabase, workGraphAt } from "../helpers/work-database.ts";
import { run } from "../effects.ts";
import { fixture } from "../fixtures.ts";
import { writeFile, readFile } from "node:fs/promises";
import { MemoryProvider } from "../../src/memory/provider.ts";
import { AgentMemory } from "../../src/memory/service.ts";
import { resolveConfig } from "../../src/config/load.ts";
import { join } from "node:path";
import { Effect } from "effect";

const capture = (key: string, content: string) => ({ request_id: RequestId.make(key), content });

test("capture survives concurrent connections, lost replies and restarts, isolated per workspace", async (t) => {
  const { graph, path } = await workDatabase(t);
  const peer = (await workGraphAt(t, path)).graph;
  const input = capture("retry", "Private.\nExact wording. #idea");
  const [ref, other] = await Promise.all([
    run(graph.ideas.save(input)),
    run(peer.ideas.save(input)),
  ]);
  assert.deepEqual(ref, other);
  const restarted = (await workGraphAt(t, path)).graph.ideas;
  assert.deepEqual(await run(restarted.save(input)), ref);
  assert.equal((await run(restarted.get(ref))).content, input.content);
  assert.equal((await run(restarted.list({}))).entries.length, 1);
  await assert.rejects(run(restarted.save({ ...input, content: "changed" })), {
    code: "IDEA_CONFLICT",
  });
  await assert.rejects(run(restarted.get({ ...ref, wording_hash: "a".repeat(64) })), {
    code: "IDEA_CHANGED",
  });
  const foreign = (await workGraphAt(t)).graph.ideas;
  const foreignRef = await run(foreign.save(input));
  assert.notDeepEqual(foreignRef, ref);
  await assert.rejects(run(foreign.get(ref)), { code: "IDEA_MISSING" });
  assert.deepEqual(await run(graph.list), []);
});

test("literal text, exact tags, UTC bounds and tied dates page distinct ideas", async (t) => {
  const { graph, path } = await workDatabase(t);
  const { ideas } = graph;
  for (let i = 0; i < 22; i++) await run(ideas.save(capture("idea-" + i, "literal_% #road")));
  await run(ideas.save(capture("other", "literalAB #roadtrip")));
  const db = new DatabaseSync(path);
  try {
    db.exec("UPDATE ideas SET created_at='2026-01-01T10:00:00.000Z'");
  } finally {
    db.close();
  }
  const query = { text: "_%", tag: "road", from: "2026-01-01", until: "2026-01-02" };
  const first = await run(ideas.list(query));
  const next = await run(ideas.list({ ...query, cursor: first.next_cursor }));
  assert.equal(first.entries.length, 20);
  assert.equal(next.entries.length, 2);
  assert.equal(new Set([...first.entries, ...next.entries].map((e) => e.reference.name)).size, 22);
  assert.deepEqual(first.entries[0]!.tags, ["road"]);
  assert.deepEqual((await run(ideas.list({ until: "2026-01-01" }))).entries, []);
  await assert.rejects(run(ideas.list({ ...query, tag: "other", cursor: first.next_cursor })), {
    code: "IDEA_CURSOR",
  });
  await assert.rejects(run(ideas.list({ from: "2026-02-31" })), { code: "IDEA_QUERY" });
});

test("ordinary work validates the selected excerpt on first acceptance and replays after source loss", async (t) => {
  const app = await run(fixture);
  t.onTestFinished(() => run(app.close()));
  const graph = app.work;
  const reference = await run(
    graph.ideas.save(capture("idea", "Private context.\nAccepted sentence.")),
  );
  const foreign = await run(
    (await workGraphAt(t)).graph.ideas.save(capture("idea", "Accepted sentence.")),
  );
  const request = {
    repository_id: RepositoryId.make("frontend"),
    title: "Add view",
    description: "Build the view",
    priority: 2,
    dependencies: [],
    request_id: RequestId.make("work"),
    thought_source: { reference, excerpt: "Accepted sentence." },
  };
  const submit = (input: typeof request) =>
    run(app.controller.admission.createWork(input, SessionId.make("ses_supervisor"))).then(
      (result) => result.issue,
    );
  for (const create of [submit, (input: typeof request) => run(graph.create(input))]) {
    const input = {
      ...request,
      request_id: RequestId.make(create === submit ? "controller" : "graph"),
    };
    const revision = await run(graph.revision);
    for (const [source, code] of [
      [{ reference, excerpt: "Other" }, "IDEA_EXCERPT"],
      [
        {
          reference: { ...reference, wording_hash: "0".repeat(64) },
          excerpt: "Accepted sentence.",
        },
        "IDEA_CHANGED",
      ],
      [{ reference: foreign, excerpt: "Accepted sentence." }, "IDEA_MISSING"],
      [
        {
          reference: { ...reference, name: "ideas/" + "0".repeat(36) },
          excerpt: "Accepted sentence.",
        },
        "IDEA_MISSING",
      ],
    ] as const) {
      await assert.rejects(create({ ...input, thought_source: source }), { code });
    }
    assert.equal(await run(graph.revision), revision);
    const issue = await create(input);
    assert.deepEqual(issue.thought_source, request.thought_source);
    assert.ok(!JSON.stringify(issue).includes("Private context"));
  }
  const issue = await submit(request);
  app.seed.db.exec("DELETE FROM ideas");
  assert.equal((await submit(request)).id, issue.id);
  await assert.rejects(submit({ ...request, title: "Changed goal" }), { code: "REQUEST_REBIND" });
  await assert.rejects(submit({ ...request, request_id: RequestId.make("new") }), {
    code: "IDEA_MISSING",
  });
});

test("first memory publication verifies a local version and contiguous wording", async (t) => {
  const { root, graph } = await workDatabase(t);
  const reference = await run(
    graph.ideas.save(capture("memory", "One sentence. Private sentence.")),
  );
  const config = await run(
    resolveConfig(
      join(root, "app"),
      join(root, "abracode.yaml"),
      `version: 1\nmodels: {default: {providerID: fixture, id: fixture}}\nmemory: ${JSON.stringify({ enabled: true, directory: join(root, "memory"), executable: "/missing/bm" })}`,
    ),
  );
  const memory = new AgentMemory(config, { projects: Effect.succeed([]) }, graph.ideas);
  t.onTestFinished(() => run(memory.close));
  const input = {
    request_id: RequestId.make("publish"),
    destination: { kind: "shared" as const },
    source: { kind: "thought" as const, reference },
    content: "Paraphrase.",
  };
  await assert.rejects(run(memory.publish(input)), { code: "IDEA_EXCERPT" });
  await assert.rejects(
    run(
      memory.publish({
        ...input,
        source: { ...input.source, reference: { ...reference, wording_hash: "a".repeat(64) } },
      }),
    ),
    { code: "IDEA_CHANGED" },
  );
  await assert.rejects(
    run(
      memory.publish({
        ...input,
        source: {
          ...input.source,
          reference: {
            ...reference,
            name: "ideas/" + "0".repeat(36),
          },
        },
      }),
    ),
    { code: "IDEA_MISSING" },
  );
});

test("publish just the chosen idea excerpt and replay its publication receipt", async (t) => {
  const { root, graph } = await workDatabase(t);
  const directory = join(root, "memory");
  const config = await run(
    resolveConfig(
      join(root, "app"),
      join(root, "app.yaml"),
      `version: 1
models: {default: {providerID: fixture, id: fixture}}
memory: ${JSON.stringify({ enabled: true, directory, executable: "/fixture/bm" })}`,
    ),
  );
  let writes = 0;
  const collection = join(directory, "vault", "abra-shared");
  const provider = vi
    .spyOn(MemoryProvider.prototype, "callEffect")
    .mockImplementation((_root, name, args) => {
      if (name === "bm_project")
        return Effect.succeed({
          projects: [
            {
              name: "abra-shared",
              source: "local",
              local_path: collection,
              external_id: "aa000000-0000-4000-8000-000000000001",
            },
          ],
        });
      assert.equal(name, "bm_write");
      writes++;
      return Effect.promise(() =>
        writeFile(join(collection, String(args.identifier)), String(args.content)),
      );
    });
  t.onTestFinished(() => {
    provider.mockRestore();
  });
  const memory = new AgentMemory(config, { projects: Effect.succeed([]) }, graph.ideas);
  t.onTestFinished(() => run(memory.close));
  const reference = await run(
    graph.ideas.save(capture("lesson", "Publish this. Private context.")),
  );
  const input = {
    request_id: RequestId.make("lesson"),
    destination: { kind: "shared" as const },
    source: { kind: "thought" as const, reference },
    content: "Publish this.",
  };
  const published = await run(memory.publish(input));
  const body = await readFile(join(collection, published.path), "utf8");
  assert.ok(body.includes(input.content));
  assert.doesNotMatch(body, /Private context|ideas\//);
  assert.deepEqual(await run(memory.publish(input)), published);
  assert.equal(writes, 1);
});

test("linked work verifies the selected idea and reads stable pages", async (t) => {
  const { graph } = await workDatabase(t);
  const input = capture("selected", "Build it.");
  const ref = await run(graph.ideas.save(input));
  const other = await run(graph.ideas.save({ ...input, request_id: RequestId.make("other") }));
  assert.deepEqual((await run(graph.ideas.usedInWork(ref))).entries, []);
  const ids = [];
  for (let i = 0; i < 22; i++) {
    const issue = await run(
      graph.create({
        request_id: RequestId.make("issue-" + i),
        repository_id: RepositoryId.make("api"),
        title: "Build it",
        description: input.content,
        dependencies: [],
        priority: 2,
        thought_source: { reference: i === 21 ? other : ref, excerpt: input.content },
      }),
    );
    if (i < 21) ids.push(issue.id);
  }
  const first = await run(graph.ideas.usedInWork(ref));
  assert.equal(first.next_offset, 20);
  const last = await run(graph.ideas.usedInWork({ ...ref, offset: first.next_offset }));
  assert.equal(last.next_offset, undefined);
  assert.deepEqual(
    [...first.entries, ...last.entries].map((row) => row.id),
    ids.sort(),
  );
  await assert.rejects(run(graph.ideas.usedInWork({ ...ref, wording_hash: "0".repeat(64) })), {
    code: "IDEA_CHANGED",
  });
  const foreign = (await workGraphAt(t)).graph;
  await assert.rejects(run(foreign.ideas.usedInWork(ref)), { code: "IDEA_MISSING" });
});
