import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Effect } from "effect";
import * as Id from "@abracode/contracts/identities";
import { CrewError } from "../../src/domain.ts";
import { readLeads } from "../../src/workflow/leads/contracts.ts";
import { run } from "../effects.ts";
import { parent, leadID, repo, declaration, prepare } from "../helpers/registered-lead.ts";
test("scoped lead proposals never create or start work until Abra accepts once; cross-project reads/dependencies are refused", async (t) => {
  const { f, lead } = await prepare();
  t.onTestFinished(() => run(f.close()));
  const other = Id.IssueId.make("other-project");
  f.seed.named(other, Id.RepositoryId.make("backend"));
  const act = f.controller.leads.action;
  await assert.rejects(
    run(act(lead.session_id, { action: "status", revision: 1, issue_id: other })),
    /outside/,
  );
  const status = await run(act(lead.session_id, { action: "status", revision: 1 }));
  assert.ok(!JSON.stringify(status).includes("other-project"));
  assert.ok(!JSON.stringify(status).includes("configuration_snapshot"));
  const batch = {
    request_id: Id.RequestId.make("proposal"),
    tasks: [
      {
        client_key: "one",
        repository_id: repo,
        title: "Investigate",
        description: "Deliver findings",
        workflow_policy: "research-only" as const,
        scope: { goal: "Deliver findings", acceptance: ["Evidence retained"], constraints: [] },
      },
    ],
  };
  for (const task of [
    { ...batch.tasks[0]!, repository_id: Id.RepositoryId.make("backend") },
    { ...batch.tasks[0]!, dependencies: [{ type: "existing" as const, issue_id: other }] },
  ])
    await assert.rejects(
      run(
        act(lead.session_id, {
          action: "propose",
          revision: 1,
          batch: { ...batch, tasks: [task] },
        }),
      ),
      /scope/,
    );
  await run(act(lead.session_id, { action: "propose", revision: 1, batch }));
  assert.equal((await run(f.work.list)).length, 2);
  assert.equal(f.runtime.prompts, 0);
  await assert.rejects(
    run(
      act(lead.session_id, {
        action: "propose",
        revision: 1,
        batch: { ...batch, tasks: [{ ...batch.tasks[0]!, title: "Different" }] },
      }),
    ),
    /rebound/,
  );
  const accepted = await run(
    f.controller.leads.control(parent, {
      action: "accept",
      id: leadID,
      revision: 1,
      request_id: batch.request_id,
    }),
  );
  assert.deepEqual(
    await run(
      f.controller.leads.control(parent, {
        action: "accept",
        id: leadID,
        revision: 1,
        request_id: batch.request_id,
      }),
    ),
    accepted,
  );
  assert.equal((await run(f.work.list)).length, 3);
  assert.equal(f.runtime.prompts, 0);
});

test("proposal acceptance recovers a graph commit without a lead receipt and synthetic notices reuse their retained identity", async (t) => {
  const { f, lead } = await prepare();
  t.onTestFinished(() => run(f.close()));
  const batch = {
    request_id: Id.RequestId.make("recover-proposal"),
    tasks: [
      {
        client_key: "research",
        repository_id: repo,
        title: "Investigation",
        description: "Collect evidence",
        workflow_policy: "research-only" as const,
        scope: { goal: "Collect evidence", acceptance: ["Retain findings"], constraints: [] },
      },
    ],
  };
  await run(f.controller.leads.action(lead.session_id, { action: "propose", revision: 1, batch }));
  const set = f.records.store.set.bind(f.records.store);
  let fail = true;
  f.records.store.set = (key, value) => {
    if (key === `lead/${leadID}` && fail && JSON.stringify(value).includes('"accepted"')) {
      fail = false;
      return Effect.fail(new CrewError("STORAGE", "lost accepted receipt"));
    }
    return set(key, value);
  };
  const acceptance = {
    action: "accept" as const,
    id: leadID,
    revision: 1,
    request_id: batch.request_id,
  };
  await assert.rejects(run(f.controller.leads.control(parent, acceptance)), /lost accepted/);
  assert.equal((await run(f.work.list)).length, 2);
  await run(f.controller.leads.control(parent, acceptance));
  assert.equal((await run(f.work.list)).length, 2);
  const notices = new Map<Id.MessageId, string>();
  let calls = 0;
  f.runtime.notify = (_s: Id.SessionId, text: string, id?: Id.MessageId) =>
    Effect.sync(() => {
      assert.ok(id);
      if (notices.has(id)) assert.equal(notices.get(id), text);
      notices.set(id, text);
      calls++;
    });
  let lose = true;
  f.records.store.set = (key, value) =>
    key === `lead/${leadID}` && lose && JSON.stringify(value).includes('"notified":true')
      ? ((lose = false), Effect.fail(new CrewError("STORAGE", "lost notice receipt")))
      : set(key, value);
  await run(f.controller.leads.scan());
  await run(f.controller.leads.scan());
  assert.equal(notices.size, 1);
  assert.equal(calls, 2);
  assert.equal((await run(readLeads(f.records)))[0]!.proposals[0]!.notified, true);
});

test("lead recall checks the live registration and native location before memory access", async (t) => {
  const { f, lead } = await prepare();
  t.onTestFinished(() => run(f.close()));
  f.config.memory = {
    enabled: true,
    directory: Id.AbsolutePath.make("/unused-memory"),
    executable: Id.AbsolutePath.make("/unused-bm"),
  };
  const calls: string[] = [];
  f.controller.memory.search = (id) => {
    calls.push(id!);
    return Effect.succeed({ entries: [] });
  };
  const query = {
    action: "memory_search" as const,
    revision: lead.revision,
    repository_id: repo,
    query: "rotation",
  };
  await run(f.controller.leads.action(lead.session_id, query));
  await assert.rejects(
    run(
      f.controller.leads.action(lead.session_id, {
        ...query,
        repository_id: Id.RepositoryId.make("other"),
      }),
    ),
    /assigned/,
  );
  f.runtime.sessions.get(lead.session_id)!.directory = Id.AbsolutePath.make("/elsewhere");
  await assert.rejects(run(f.controller.leads.action(lead.session_id, query)), /moved/);
  f.runtime.sessions.get(lead.session_id)!.directory = f.config.home;
  await run(
    f.controller.leads.control(parent, {
      ...declaration,
      expected_revision: lead.revision,
      enabled: false,
    }),
  );
  await assert.rejects(run(f.controller.leads.action(lead.session_id, query)), /current/);
  assert.deepEqual(calls, [repo]);
});
