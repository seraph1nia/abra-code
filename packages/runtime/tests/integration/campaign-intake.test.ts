import { Agent } from "@opencode/schema/agent";
import { CrewError } from "../../src/domain.ts";
import { captureConfiguration } from "../../src/config/snapshot.ts";
import { axFixtureEnvironment } from "../helpers/ax-fixture.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { WorkerSessions } from "../../src/workflow/sessions.ts";
import { CampaignGuards } from "../../src/workflow/campaign-guards.ts";
import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Effect } from "effect";
import * as Id from "@abracode/contracts/identities";
import { run } from "../effects.ts";
import { fixture } from "../fixtures.ts";
import { workDatabase } from "../helpers/work-database.ts";
import { campaignInput } from "../helpers/campaign.ts";
import { SqliteWorkGraph } from "../../src/work/graph.ts";
import { normalizeCampaign, type CampaignInput } from "../../src/work/campaign.ts";

test("campaign and ordinary member mapping commit once across restart and reordered retries", async (t) => {
  const { graph, path } = await workDatabase(t);
  const input = campaignInput();
  const first = await run(graph.campaigns.create(input));
  assert.equal(first.members.length, 2);
  assert.equal((await run(graph.list)).length, 2);
  await run(
    Effect.gen(function* () {
      const reopened = yield* SqliteWorkGraph.open(path);
      const retry = yield* reopened.campaigns.create({
        ...input,
        tasks: input.tasks.slice().reverse(),
        repositories: input.repositories.slice().reverse(),
      });
      assert.deepEqual(retry, first);
      assert.deepEqual(yield* reopened.campaigns.forMember(first.members[0]!.issue_id), first);
      const changed = { ...input, goal: "Changed goal" };
      yield* Effect.promise(() =>
        assert.rejects(run(reopened.campaigns.create(changed)), { code: "REQUEST_REBIND" }),
      );
      const tasks = yield* reopened.list;
      assert.equal(tasks.length, 2);
      assert.ok(tasks.every((t) => t.status === "open" && !t.assignee));
    }),
  );
});

test("invalid campaign scope and a late SQL fault leave no campaign, members or ordinary batch", async (t) => {
  const { graph } = await workDatabase(t);
  const input = campaignInput();
  const malformed: unknown[] = [
    { ...input, goal: " " },
    { ...input, tasks: [...input.tasks, input.tasks[0]] },
    {
      ...input,
      tasks: input.tasks.map((t) =>
        t.client_key === "api-expand"
          ? { ...t, dependencies: [{ type: "local", client_key: "consumer" }] }
          : t,
      ),
    },
    { ...input, bases: { ...input.bases, consumer: "migrate" } },
    {
      ...input,
      stages: input.stages.map((s, i) =>
        i === 0
          ? {
              ...s,
              combinations: [{ key: "foreign", sources: { api: "consumer", frontend: "initial" } }],
            }
          : s,
      ),
    },
    {
      ...input,
      tasks: Array.from({ length: 33 }, (_, i) => ({
        ...input.tasks[0],
        client_key: "member-" + i,
      })),
    },
    { ...input, accepted: true },
  ];
  for (const raw of malformed) {
    assert.throws(() => normalizeCampaign(raw));
    await assert.rejects(run(graph.campaigns.create(raw as CampaignInput)));
  }
  graph["db"].exec(
    "CREATE TRIGGER campaign_fault BEFORE INSERT ON campaign_members BEGIN SELECT RAISE(ABORT,'injected late member failure'); END",
  );
  await assert.rejects(run(graph.campaigns.create(input)));
  for (const table of [
    "campaigns",
    "campaign_stages",
    "campaign_members",
    "campaign_checks",
    "work_batches",
    "batch_items",
    "issues",
  ])
    assert.equal(
      graph["db"].prepare(`SELECT count(*) AS count FROM ${table}`).get()!.count,
      0,
      table,
    );
  graph["db"].exec("DROP TRIGGER campaign_fault");
  assert.equal((await run(graph.campaigns.create(input))).members.length, 2);
});

test("campaign management requires explicit enablement, current Supervisor and owned registered resources", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const sender = Id.SessionId.make("ses_supervisor");
  await run(f.controller.execution.recordSupervisor(sender));
  const api = (await run(f.records.project(Id.RepositoryId.make("api"))))!;
  const frontend = (await run(f.records.project(Id.RepositoryId.make("frontend"))))!;
  const input = campaignInput({
    api: await run(f.git.head(api.path)),
    frontend: await run(f.git.head(frontend.path)),
  });
  await assert.rejects(run(f.controller.admission.createCampaign(input, sender)), {
    code: "CAMPAIGN_DISABLED",
  });
  Object.assign(f.config, { mission_pilot: true });
  await assert.rejects(
    run(f.controller.admission.createCampaign(input, Id.SessionId.make("ses_worker"))),
    { code: "FORBIDDEN" },
  );
  const foreign = {
    ...input,
    repositories: input.repositories.map((r, i) =>
      i === 0 ? { ...r, repository_id: Id.RepositoryId.make("foreign") } : r,
    ),
    tasks: input.tasks.map((task, i) =>
      i === 0 ? { ...task, repository_id: Id.RepositoryId.make("foreign") } : task,
    ),
    stages: input.stages.map((s) => ({
      ...s,
      outputs: Object.fromEntries(
        Object.entries(s.outputs).map(([k, v]) => [k === "api" ? "foreign" : k, v]),
      ),
      combinations: s.combinations.map((c) => ({
        ...c,
        sources: Object.fromEntries(
          Object.entries(c.sources).map(([k, v]) => [k === "api" ? "foreign" : k, v]),
        ),
      })),
    })),
  };
  await assert.rejects(run(f.controller.admission.createCampaign(foreign, sender)), {
    code: "CAMPAIGN_SCOPE",
  });
  assert.equal((await run(f.work.list)).length, 0);
  const result = await run(f.controller.admission.createCampaign(input, sender));
  assert.equal(result.members.length, 2);
  assert.equal(f.runtime.creates, 0);
  assert.equal(f.runtime.prompts, 0);
  await assert.rejects(
    run(
      f.controller.admission.checkCampaign(
        {
          action: "start",
          campaign_id: result.id,
          stage: "expand",
          request_id: Id.RequestId.make("before-delivery"),
        },
        sender,
      ),
    ),
    { code: "CAMPAIGN_MEMBER" },
  );
  await assert.rejects(
    run(
      f.controller.admission.checkCampaign(
        {
          action: "start",
          campaign_id: result.id,
          stage: "expand",
          request_id: Id.RequestId.make("forged-worker"),
        },
        Id.SessionId.make("ses_worker"),
      ),
    ),
    { code: "FORBIDDEN" },
  );
  const mission = await run(f.controller.queries.missions.read(result.id));
  assert.equal(mission.stages[0]!.accepted, undefined);
  assert.equal(mission.stages[0]!.members[0]!.cleanup, "not_started");
  assert.equal(
    mission.stages[1]!.members[0]!.blocker,
    "Previous stage needs independent compatibility acceptance",
  );
  await assert.rejects(
    run(f.controller.queries.missions.read(result.id, Id.ContentHash.make("0".repeat(64)))),
    { code: "CAMPAIGN_MISSING" },
  );
  assert.equal(f.runtime.creates, 0);
  const consumer = result.members.find((m) => m.key === "consumer")!;
  const readiness = (await run(f.controller.queries.readinessFor([consumer.issue_id]))).get(
    consumer.issue_id,
  )!;
  assert.equal(readiness.eligible, false);
  assert.ok(
    readiness.blockers.some((message) => message.includes("independent compatibility check")),
  );
  await assert.rejects(run(f.controller.execution.start(consumer.issue_id)), {
    code: "CAMPAIGN_CHECK_REQUIRED",
  });
  assert.equal(await run(f.records.execution(consumer.issue_id)), undefined);
  const expansion = result.members.find((m) => m.key === "api-expand")!;
  const captured = await run(f.controller.queries.campaigns.base(expansion.issue_id));
  assert.equal(captured?.head, input.repositories.find((r) => r.repository_id === "api")!.head);
  await run(
    f.git.run(api.path, ["commit", "--allow-empty", "-m", "Unrelated default-branch movement"]),
  );
  const advanced = await run(f.git.head(api.path));
  await run(f.git.run(api.path, ["push", "origin", `${advanced}:refs/heads/main`]));
  await assert.rejects(run(f.controller.execution.start(expansion.issue_id)), {
    code: "CAMPAIGN_STALE",
  });
  assert.equal(await run(f.records.execution(expansion.issue_id)), undefined);
  await assert.rejects(
    run(
      f.controller.admission.createWork(
        {
          repository_id: input.tasks[0]!.repository_id,
          title: input.tasks[0]!.title,
          description: input.tasks[0]!.description,
          request_id: input.request_id,
        },
        sender,
      ),
    ),
    { code: "REQUEST_REBIND" },
  );
});

test("explicit, scheduled and returning worker admissions preserve one unsatisfied campaign prerequisite", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  Object.assign(f.config, { mission_pilot: true, auto_schedule: true });
  const supervisor = Id.SessionId.make("ses_supervisor");
  await run(f.controller.execution.recordSupervisor(supervisor));
  f.runtime.sessions.set(supervisor, {
    id: supervisor,
    directory: f.config.home,
    agent: Agent.ID.make("abra"),
    busy: false,
  });
  const input = campaignInput({
    api: await run(f.git.head((await run(f.records.project(Id.RepositoryId.make("api"))))!.path)),
    frontend: await run(
      f.git.head((await run(f.records.project(Id.RepositoryId.make("frontend"))))!.path),
    ),
  });
  const campaign = await run(f.controller.admission.createCampaign(input, supervisor));
  const consumer = campaign.members.find((m) => m.key === "consumer")!;
  await assert.rejects(run(f.controller.execution.start(consumer.issue_id)), {
    code: "CAMPAIGN_CHECK_REQUIRED",
  });
  const ready = (await run(f.controller.queries.readinessFor([consumer.issue_id]))).get(
    consumer.issue_id,
  )!;
  assert.ok(ready.blockers.some((b) => b.includes("independent compatibility check")));
  const retained = await retainedExecution({
    issue_id: consumer.issue_id,
    configuration_snapshot: {
      definitions: {},
      ...captureConfiguration(f.config),
      sandbox: axFixtureEnvironment,
    },
  });
  let turns = 0;
  const sessions = new WorkerSessions(
    f.config,
    f.records,
    {
      coding: { reconcileVerification: (e: typeof retained.execution) => Effect.succeed(e) },
      create: () => {
        turns++;
        return Effect.die("Campaign guard must run before native admission");
      },
    } as never,
    { releaseIfPreparing: () => Effect.void } as never,
    f.records.coordination,
    f.controller.queries,
    f.git,
    f.spec,
    {} as never,
    { idle: () => Effect.void } as never,
    {} as never,
    new CampaignGuards(f.records, f.work, f.controller.queries.campaigns),
  );
  await assert.rejects(run(sessions.launch(retained.execution, "apply")), {
    code: "CAMPAIGN_CHECK_REQUIRED",
  });
  assert.equal(turns, 0);
  const unrelated = Id.IssueId.make("unrelated-stage-prerequisite");
  f.seed.named(unrelated);
  const attempted: string[] = [];
  f.controller.execution.start = (id) =>
    Effect.sync(() => {
      attempted.push(id);
    }).pipe(
      Effect.andThen(
        Effect.fail(new CrewError("FIXTURE_ADMISSION", "Record scheduler selection only")),
      ),
    );
  await run(f.scheduler.tick());
  assert.ok(attempted.includes(unrelated));
  assert.ok(!attempted.includes(consumer.issue_id));
  assert.equal(await run(f.records.execution(consumer.issue_id)), undefined);
});
