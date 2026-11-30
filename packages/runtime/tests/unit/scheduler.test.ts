import assert from "node:assert/strict";
import { test, type TestContext } from "vite-plus/test";
import { Effect } from "effect";
import { Agent } from "@opencode/schema/agent";
import { CrewError } from "../../src/domain.ts";
import * as Id from "@abracode/contracts/identities";
import { fixture } from "../fixtures.ts";
import { run } from "../effects.ts";

async function setup(t: TestContext) {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const supervisor = Id.SessionId.make("ses_supervisor");
  f.config.auto_schedule = true;
  await run(f.controller.execution.recordSupervisor(supervisor));
  f.runtime.sessions.set(supervisor, {
    id: supervisor,
    directory: f.config.home,
    agent: Agent.ID.make("abra"),
    busy: false,
  });
  return { ...f, supervisor };
}

test("equal-priority repositories rotate fairly while failures do not block other admissions", async (t) => {
  const f = await setup(t),
    order: string[] = [];
  for (const repo of ["api", "frontend", "worker"])
    for (let index = 1; index <= 2; index++)
      f.seed.named(Id.IssueId.make(`${repo}-${index}`), Id.RepositoryId.make(repo));
  f.controller.execution.start = (id) =>
    Effect.sync(() => {
      order.push(id);
    }).pipe(
      Effect.andThen(Effect.fail(new CrewError("FIXTURE_ADMISSION", "Scripted failed admission"))),
    );
  const result = await run(f.scheduler.tick());
  assert.equal(result.length, 6);
  assert.deepEqual(order, ["api-1", "frontend-1", "worker-1", "api-2", "frontend-2", "worker-2"]);
  assert.equal(f.runtime.creates, 0);
});

test("automatic admission requires native central Abra and does not spend a cursor without it", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  f.config.auto_schedule = true;
  f.seed.named(Id.IssueId.make("no-authority"));
  assert.deepEqual(await run(f.scheduler.tick()), []);
  assert.ok(
    (await run(f.controller.queries.ready()))[0].blocker_details.some(
      (b) => b.code === "authority",
    ),
  );
  const supervisor = Id.SessionId.make("ses_missing");
  await run(f.controller.execution.recordSupervisor(supervisor));
  assert.deepEqual(await run(f.scheduler.tick()), []);
  f.runtime.sessions.set(supervisor, {
    id: supervisor,
    directory: f.config.home,
    agent: Agent.ID.make("build"),
    busy: false,
  });
  assert.deepEqual(await run(f.scheduler.tick()), []);
  f.runtime.sessions.get(supervisor)!.agent = Agent.ID.make("abra");
  f.runtime.sessions.get(supervisor)!.directory = Id.AbsolutePath.make("/other");
  assert.deepEqual(await run(f.scheduler.tick()), []);
  assert.equal(await run(f.records.store.get(Id.StorageKey.make("scheduler/rotation"))), undefined);
  assert.equal(f.runtime.creates, 0);
});
