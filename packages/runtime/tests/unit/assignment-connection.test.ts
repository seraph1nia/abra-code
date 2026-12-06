import { axFixtureEnvironment, axFixtureTask } from "../helpers/ax-fixture.ts";
import { Event } from "@opencode/schema/event";
import { run } from "../effects.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Deferred, Effect, Fiber } from "effect";
import { NodeHttpClient } from "@effect/platform-node";
import { OpenCode } from "@opencode/client/effect";
import { test, vi } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import { CrewError } from "../../src/errors.ts";
import { Ax } from "../../src/sandbox/ax.ts";
import { sandboxServices } from "../../src/sandbox/services.ts";
import type { Route } from "../../src/sandbox/assignments.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";

test("active reads reuse their client, reject late results, and drain independently on pause", async (t) => {
  const f = await retainedExecution();
  const route: Route = {
    assignment: {
      browser_layout: "external-v1" as const,
      issue_id: f.execution.issue_id,
      execution_id: f.execution.execution_id,
      generation: 0,
      actor_uid: Id.ActorUid.make(randomUUID()),
      session_id: Id.SessionId.make("ses_first"),
      prompt_id: Id.MessageId.make("msg_first"),
      role: "apply",
    },
    environment: axFixtureEnvironment,
    name: "first",
    profile_uid: Id.AxProfileUid.make(randomUUID()),
    ax: axFixtureTask().ax,
  };
  const other = {
    ...route,
    name: "other",
    assignment: {
      ...route.assignment,
      actor_uid: Id.ActorUid.make(randomUUID()),
      issue_id: Id.IssueId.make("other"),
      execution_id: Id.ExecutionId.make("other"),
      session_id: Id.SessionId.make("ses_other"),
    },
  };
  const service = sandboxServices(f.records);
  t.onTestFinished(() => Effect.runPromise(service.close));
  const allocate = vi
    .spyOn(Ax.prototype, "client")
    .mockImplementation(() =>
      OpenCode.make({ baseUrl: "http://fixture.invalid" }).pipe(
        Effect.provide(NodeHttpClient.layerNodeHttp),
      ),
    );
  const closeRead = vi
    .spyOn(Ax.prototype, "withClient")
    .mockImplementation(() => Effect.fail(new CrewError("OFFLINE", "No final observation")));
  const suspend = vi.spyOn(Ax.prototype, "suspend").mockResolvedValue(undefined);
  try {
    await Effect.runPromise(
      Effect.gen(function* () {
        const e = yield* f.records.commitOwned(f.execution, {
          sandbox_actor: { current: route, earlier: [] },
        });
        yield* f.records.create({
          ...f.execution,
          issue_id: other.assignment.issue_id,
          execution_id: other.assignment.execution_id,
          sandbox_actor: { current: other, earlier: [] },
        });
        const a = yield* service.connections.withClient(route, (c) => Effect.succeed(c));
        assert.equal(yield* service.connections.withClient(route, (c) => Effect.succeed(c)), a);
        assert.equal(allocate.mock.calls.length, 1);
        assert.equal(allocate.mock.calls[0][0].profile_uid, route.profile_uid);
        const entered = yield* Deferred.make<void>();
        const release = yield* Deferred.make<void>();
        const read = yield* service.connections
          .withClient(route, () =>
            Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release))),
          )
          .pipe(Effect.result, Effect.forkChild);
        yield* Deferred.await(entered);
        const stopping = yield* service.lifecycle.stop(route, "paused").pipe(Effect.forkChild);
        yield* Effect.yieldNow;
        assert.equal(
          yield* service.connections.withClient(other, () =>
            Effect.succeed("other issue progressing"),
          ),
          "other issue progressing",
        );
        yield* Deferred.succeed(release, undefined);
        assert.equal((yield* Fiber.join(read))._tag, "Failure");
        yield* Fiber.join(stopping);
        assert.equal(suspend.mock.calls.length, 1);
        assert.equal(
          (yield* service.resolver.route(route.assignment.session_id))?.stopped,
          "paused",
        );
        const restarted = sandboxServices(f.records);
        const paused = yield* restarted.connections
          .withClient(route, () => Effect.succeed("unexpected"))
          .pipe(Effect.result);
        assert.equal(paused._tag, "Failure");
        assert.equal(allocate.mock.calls.length, 2);
        const changed = yield* service.connections
          .withClient(other, () =>
            f.records.commitOwned(
              {
                ...e,
                issue_id: other.assignment.issue_id,
                execution_id: other.assignment.execution_id,
              },
              {
                sandbox_actor: {
                  current: { ...other, assignment: { ...other.assignment, generation: 1 } },
                  earlier: [],
                },
              },
            ),
          )
          .pipe(Effect.result);
        assert.equal(changed._tag, "Failure");
        const invalidStop = yield* service.lifecycle
          .stop({ ...other, assignment: { ...other.assignment, generation: 1 } }, "completed")
          .pipe(Effect.result);
        assert.equal(invalidStop._tag, "Failure");
        assert.equal(suspend.mock.calls.length, 1);
      }),
    );
  } finally {
    allocate.mockRestore();
    closeRead.mockRestore();
    suspend.mockRestore();
  }
});

test("a quiet observer reconciles a missed event and reconnects without rebuilding its client", async () => {
  const { TestClock } = await import("effect/testing");
  const { Stream } = await import("effect");
  const { fixture } = await import("../fixtures.ts");
  const f = await run(fixture);
  try {
    const { records, execution } = await retainedExecution();
    const route: Route = {
      name: "writer",
      profile_uid: Id.AxProfileUid.make(randomUUID()),
      ax: axFixtureTask().ax,
      environment: axFixtureEnvironment,
      assignment: {
        browser_layout: "external-v1" as const,
        issue_id: execution.issue_id,
        execution_id: execution.execution_id,
        generation: execution.control_generation,
        actor_uid: Id.ActorUid.make(randomUUID()),
        session_id: Id.SessionId.make("ses_watch"),
        prompt_id: Id.MessageId.make("msg_watch"),
        role: "apply",
      },
    };
    await Effect.runPromise(
      records.commitOwned(execution, {
        sandbox_actor: { earlier: [], current: route },
        active_role: "apply",
        apply_session_id: route.assignment.session_id,
      }),
    );
    const service = sandboxServices(records);
    const archive = vi.spyOn(service.evidence.archive, "capture").mockReturnValue(Effect.undefined);
    let reads = 0,
      connections = 0,
      closed = 0;
    const collect = vi.spyOn(service.reports, "collect").mockImplementation(() =>
      Effect.suspend(() => {
        reads++;
        return reads === 1
          ? Effect.sleep("3 seconds").pipe(Effect.as(false))
          : Effect.succeed(false);
      }),
    );
    const retain = vi
      .spyOn(Ax.prototype, "withClient")
      .mockImplementation(() => Effect.fail(new CrewError("OFFLINE", "No final observation")));
    const suspend = vi.spyOn(Ax.prototype, "suspend").mockResolvedValue(undefined);
    const allocate = vi.spyOn(Ax.prototype, "client").mockImplementation(() =>
      OpenCode.make({ baseUrl: "http://fixture.invalid" }).pipe(
        Effect.provide(NodeHttpClient.layerNodeHttp),
        Effect.tap((c) =>
          Effect.sync(() => {
            vi.spyOn(c.event, "subscribe").mockImplementation(() => {
              connections++;
              const connected = Stream.make({
                type: "server.connected" as const,
                id: Event.ID.make("evt_connected"),
                data: {},
              });
              return connections === 1
                ? connected
                : connected.pipe(
                    Stream.concat(Stream.never),
                    Stream.ensuring(
                      Effect.sync(() => {
                        closed++;
                      }),
                    ),
                  );
            });
          }),
        ),
      ),
    );
    try {
      await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            yield* service.reports.monitor(f.controller);
            yield* TestClock.adjust("1 second");
            assert.equal(reads, 1);
            yield* TestClock.adjust("4 seconds");
            assert.equal(connections, 2);
            assert.equal(reads, 2);
            yield* TestClock.adjust("11 seconds");
            assert.equal(reads, 3);
            assert.equal(allocate.mock.calls.length, 1);
            yield* service.lifecycle.stop(route, "paused");
            yield* TestClock.adjust("20 seconds");
            assert.equal(reads, 3);
            assert.equal(connections, 2);
            assert.deepEqual(service.connections.observing, []);
          }),
        ).pipe(Effect.provide(TestClock.layer())),
      );
      assert.equal(closed, 1);
    } finally {
      archive.mockRestore();
      collect.mockRestore();
      retain.mockRestore();
      suspend.mockRestore();
      allocate.mockRestore();
    }
  } finally {
    await run(f.close());
  }
});

test("the issue retains its last workspace diff across a role change and disconnection", async (t) => {
  const { records, execution } = await retainedExecution({
    base_commit: Id.Commit.make("a".repeat(40)),
  });
  const first: Route = {
    name: "writer",
    profile_uid: Id.AxProfileUid.make(randomUUID()),
    ax: axFixtureTask().ax,
    environment: axFixtureEnvironment,
    assignment: {
      browser_layout: "external-v1" as const,
      issue_id: execution.issue_id,
      execution_id: execution.execution_id,
      generation: 0,
      actor_uid: Id.ActorUid.make(randomUUID()),
      session_id: Id.SessionId.make("ses_explore"),
      prompt_id: Id.MessageId.make("msg_explore"),
      role: "explore",
    },
  };
  const apply = {
    ...first,
    assignment: {
      ...first.assignment,
      role: "apply" as const,
      session_id: Id.SessionId.make("ses_apply"),
      prompt_id: Id.MessageId.make("msg_apply"),
    },
  };
  const file = Id.RelativePath.make("new.txt");
  const service = sandboxServices(records);
  t.onTestFinished(() => Effect.runPromise(service.close));
  const allocate = vi.spyOn(Ax.prototype, "client").mockImplementation(() =>
    OpenCode.make({ baseUrl: "http://fixture.invalid" }).pipe(
      Effect.provide(NodeHttpClient.layerNodeHttp),
      Effect.tap((c) =>
        Effect.sync(() => {
          vi.spyOn(c.vcs, "diff").mockReturnValue(
            Effect.succeed({
              location: { directory: Id.AbsolutePath.make("/workspace") },
              data: [{ file, status: "added", additions: 1, deletions: 0, patch: "+hello" }],
            }),
          );
        }),
      ),
    ),
  );
  try {
    const explore = await run(
      records.commitOwned(execution, { sandbox_actor: { current: first, earlier: [] } }),
    );
    const live = await run(service.evidence.diff(explore, "all"));
    assert.equal(live.source, "Live sandbox");
    const next = await run(
      records.commitOwned(explore, {
        sandbox_actor: { current: apply, earlier: [{ ...first, stopped: "completed" }] },
      }),
    );
    allocate.mockImplementation(() =>
      Effect.fail(new CrewError("SANDBOX_UNAVAILABLE", "Router offline")),
    );
    const offline = await run(service.evidence.diff(next, "all", file));
    assert.equal(offline.source, "Last observed");
    assert.equal(offline.at, live.at);
    assert.equal(offline.patch, "+hello");
    await assert.rejects(run(service.evidence.diff(next, "session")), /Router offline/);
    const paused = await run(
      records.commitOwned(next, {
        sandbox_actor: {
          current: { ...apply, stopped: "paused" },
          earlier: next.sandbox_actor!.earlier,
        },
      }),
    );
    const calls = allocate.mock.calls.length;
    assert.equal(
      (await run(sandboxServices(records).evidence.diff(paused, "all", file))).patch,
      offline.patch,
    );
    assert.equal(allocate.mock.calls.length, calls);
  } finally {
    allocate.mockRestore();
  }
});

test("a late observation cannot cross a role change even when the actor and generation stay the same", async (t) => {
  const f = await retainedExecution();
  const route: Route = {
    name: "writer",
    profile_uid: Id.AxProfileUid.make(randomUUID()),
    ax: axFixtureTask().ax,
    environment: axFixtureEnvironment,
    assignment: {
      browser_layout: "external-v1" as const,
      issue_id: f.execution.issue_id,
      execution_id: f.execution.execution_id,
      generation: 0,
      actor_uid: Id.ActorUid.make(randomUUID()),
      role: "apply",
      session_id: Id.SessionId.make("ses_role"),
      prompt_id: Id.MessageId.make("msg_role"),
    },
  };
  const e = await Effect.runPromise(
    f.records.commitOwned(f.execution, {
      active_role: "apply",
      sandbox_actor: { current: route, earlier: [] },
    }),
  );
  const service = sandboxServices(f.records);
  t.onTestFinished(() => Effect.runPromise(service.close));
  const allocate = vi
    .spyOn(Ax.prototype, "client")
    .mockImplementation(() =>
      OpenCode.make({ baseUrl: "http://fixture.invalid" }).pipe(
        Effect.provide(NodeHttpClient.layerNodeHttp),
      ),
    );
  t.onTestFinished(async () => allocate.mockRestore());
  await assert.rejects(
    Effect.runPromise(
      service.connections.withClient(route, () =>
        f.records.commitOwned(e, { active_role: "review" }),
      ),
    ),
    /active role changed/,
  );
});
