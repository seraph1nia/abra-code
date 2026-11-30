import assert from "node:assert/strict";
import { Deferred, Effect, Exit, Fiber, Scope, Stream } from "effect";
import { TestClock } from "effect/testing";
import { test, vi, type TestContext } from "vite-plus/test";
import { AbsolutePath } from "@abracode/contracts/identities";
import { CrewError } from "../../src/domain.ts";
import * as clients from "../../src/opencode/client.ts";
import { NativeWebBackend } from "../../src/web/backend.ts";
import { WorkspaceFeed } from "../../src/web/agent.ts";
import type { WorkspaceSnapshot } from "../../src/web/contracts.ts";

type Client = Effect.Success<ReturnType<typeof clients.makeClient>>;
type Refusal = { type: "refused"; message: string; data: { code: string } };
type ChangeEvent = {
  type: "rpc.abracode-visibility.changed";
  data: { home: AbsolutePath; scope: { projects: true } };
};

function nativeBackend(t: TestContext) {
  const home = AbsolutePath.make("/fixture/connection-recovery");
  const session = {
    agent: "abra",
    location: { directory: String(home) },
    metadata: { abracode_supervisor_home: String(home) },
    time: {},
  };
  const get = vi.fn(
    ({ sessionID }: { sessionID: string }): Effect.Effect<typeof session, CrewError> =>
      Effect.sync(() => {
        assert.equal(sessionID, "ses_connection-recovery");
        return session;
      }),
  );
  const projects = vi.fn((): Effect.Effect<readonly [], CrewError | Refusal> => Effect.succeed([]));
  const subscribe = vi.fn((): Stream.Stream<ChangeEvent, CrewError> => Stream.never);
  const messages = vi.fn(() => Effect.succeed({ data: [], cursor: {} }));
  const sections = {
    projects: [] as WorkspaceSnapshot["projects"],
    receipts: [],
    surfaces: [],
    presentations: { entries: [], truncated: false },
  };
  const observeSections = vi.fn(() => Effect.succeed(sections));
  const submit = vi.fn(() => Effect.die("Unexpected native submission"));
  const interrupt = vi.fn(() => Effect.die("Unexpected native interruption"));
  const client = {
    session: {
      get,
      form: { list: () => Effect.succeed([]) },
      inbox: { list: () => Effect.succeed([]) },
      interrupt,
    },
    message: { list: messages },
    permission: { list: () => Effect.succeed([]) },
    rpc: () => ({
      projects,
      observeSections,
      snapshot: () => Effect.succeed({ home, at: "2026-11-30T12:00:00Z", work: [] }),
      submit,
    }),
    event: { subscribe },
  };
  const make = vi
    .spyOn(clients, "makeClient")
    .mockReturnValue(Effect.succeed(client as unknown as Client));
  t.onTestFinished(() => make.mockRestore());
  const discover = vi.fn(() => Effect.succeed({ url: "http://127.0.0.1:31337" }));
  const backend = new NativeWebBackend(home, "ses_connection-recovery", Effect.suspend(discover));
  return {
    backend,
    client,
    make,
    discover,
    projects,
    subscribe,
    get,
    session,
    messages,
    home,
    sections,
    observeSections,
    submit,
    interrupt,
  };
}

for (const source of ["request", "subscription"] as const)
  test(`a delayed old ${source} failure cannot discard the replacement native client`, async (t) => {
    const f = nativeBackend(t);
    const entered = Deferred.makeUnsafe<void>();
    const release = Deferred.makeUnsafe<void>();
    const failed = Effect.fail(new CrewError("WEB_SERVICE", "Old connection closed"));
    const delayed = Deferred.succeed(entered, undefined).pipe(
      Effect.andThen(Deferred.await(release)),
      Effect.andThen(failed),
    );
    const oldProjects = vi.fn(() => failed);
    if (source === "request") oldProjects.mockReturnValueOnce(delayed);
    const old = {
      ...f.client,
      rpc: () => ({ projects: oldProjects }),
      event: { subscribe: () => Stream.fromEffect(delayed) },
    };
    f.make.mockReturnValueOnce(Effect.succeed(old as unknown as Client));
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const pending = yield* (
            source === "request" ? f.backend.repositories : Stream.runDrain(f.backend.changes)
          ).pipe(Effect.result, Effect.forkScoped);
          yield* Deferred.await(entered);
          yield* f.backend.repositories;
          assert.equal(f.discover.mock.calls.length, 2);
          yield* Deferred.succeed(release, undefined);
          const outcome = yield* Fiber.join(pending);
          assert.equal(outcome._tag, source === "request" ? "Success" : "Failure");
          yield* f.backend.repositories;
          assert.equal(f.discover.mock.calls.length, 2);
          assert.equal(f.make.mock.calls.length, 2);
        }),
      ),
    );
  });

test("a native domain refusal preserves its code without rediscovery or replay", async (t) => {
  const f = nativeBackend(t);
  f.projects.mockReturnValue(
    Effect.fail({
      type: "refused",
      message: "Current authority required",
      data: { code: "AUTHORITY_REQUIRED" },
    }),
  );
  const result = await Effect.runPromise(Effect.result(f.backend.repositories));
  assert.equal(result._tag, "Failure");
  if (result._tag === "Failure") {
    assert.equal(result.failure.code, "AUTHORITY_REQUIRED");
    assert.equal(result.failure.message, "Current authority required");
  }
  assert.equal(f.projects.mock.calls.length, 1);
  f.projects.mockReturnValue(Effect.succeed([]));
  await Effect.runPromise(f.backend.repositories);
  assert.equal(f.discover.mock.calls.length, 1);
  assert.equal(f.get.mock.calls.length, 1);
});

for (const field of ["agent", "checkout", "supervisor-home"] as const)
  for (const phase of ["initial acquisition", "session revalidation"] as const)
    test(`${phase} rejects a changed ${field} before downstream native reads`, async (t) => {
      const f = nativeBackend(t);
      if (phase === "session revalidation") {
        await Effect.runPromise(f.backend.repositories);
        await Effect.runPromise(f.backend.repositories);
        assert.equal(f.get.mock.calls.length, 1, "Cached operations add no session reads");
      }
      if (field === "agent") f.session.agent = "apply";
      if (field === "checkout") f.session.location.directory = "/foreign/checkout";
      if (field === "supervisor-home")
        f.session.metadata.abracode_supervisor_home = "/foreign/home";
      const result = await Effect.runPromise(Effect.result(f.backend.snapshot));
      assert.equal(result._tag, "Failure");
      if (result._tag === "Failure") assert.equal(result.failure.code, "ABRA_REQUIRED");
      assert.equal(f.messages.mock.calls.length, 0);
      assert.equal(f.projects.mock.calls.length, phase === "initial acquisition" ? 0 : 2);
      assert.equal(f.get.mock.calls.length, phase === "initial acquisition" ? 1 : 2);
      assert.equal(f.discover.mock.calls.length, 1);
    });

for (const termination of ["EOF", "failure"] as const)
  test(`native backend and feed recover after ${termination} before fallback and cancel recovery on disposal`, async (t) => {
    const f = nativeBackend(t);
    const ended = Deferred.makeUnsafe<void>();
    const changed = Deferred.makeUnsafe<void>();
    const endedAgain = Deferred.makeUnsafe<void>();
    let generation = 1;
    let subscriptions = 0;
    let active = 0;
    f.discover.mockImplementation(() =>
      Effect.succeed({ url: `http://127.0.0.1:${31337 + generation}` }),
    );
    f.make.mockImplementation(() => {
      const installed = generation;
      return Effect.succeed({
        ...f.client,
        session: {
          ...f.client.session,
          get: (input: { sessionID: string }) =>
            installed === generation
              ? f.get(input)
              : Effect.fail(new CrewError("WEB_SERVICE", "Old endpoint closed")),
        },
      } as unknown as Client);
    });
    f.subscribe.mockImplementation(() =>
      Stream.unwrap(
        Effect.sync(() => {
          subscriptions++;
          active++;
          const first = subscriptions === 1;
          const events = first
            ? Stream.empty
            : Stream.fromEffect(Deferred.await(changed)).pipe(
                Stream.as({
                  type: "rpc.abracode-visibility.changed" as const,
                  data: { home: f.home, scope: { projects: true as const } },
                }),
              );
          return Stream.concat(
            events,
            Stream.fromEffect(Deferred.await(first ? ended : endedAgain)).pipe(
              Stream.flatMap(() =>
                termination === "EOF"
                  ? Stream.empty
                  : Stream.fail(new CrewError("WEB_SERVICE", "Native stream closed")),
              ),
            ),
          ).pipe(Stream.ensuring(Effect.sync(() => active--)));
        }),
      ),
    );
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const scope = yield* Effect.acquireRelease(Scope.make(), (owned) =>
            Scope.close(owned, Exit.void),
          );
          const feed = yield* WorkspaceFeed.make(f.backend).pipe(
            Effect.provideService(Scope.Scope, scope),
          );
          const snapshots: WorkspaceSnapshot[] = [];
          const observer = yield* feed.updates.pipe(
            Stream.runForEach((event) =>
              Effect.sync(() => {
                if (event.type === "snapshot") snapshots.push(event.snapshot);
              }),
            ),
            Effect.forkScoped,
          );
          yield* TestClock.adjust("0 millis");
          assert.equal(snapshots.length, 1);
          assert.equal(subscriptions, 1);
          if (termination === "failure") generation++;
          yield* Deferred.succeed(ended, undefined);
          yield* TestClock.adjust("2 seconds");
          assert.equal(subscriptions, 2, "Resubscription must precede the five-second fallback");
          assert.equal(f.discover.mock.calls.length, generation);
          assert.equal(f.make.mock.calls.at(-1)?.[0].url, `http://127.0.0.1:${31337 + generation}`);
          f.sections.projects = [{ id: "fixture", name: "Recovered", path: "/fixture" }];
          yield* Deferred.succeed(changed, undefined);
          yield* TestClock.adjust("200 millis");
          assert.equal(snapshots.at(-1)?.projects[0]?.name, "Recovered");
          assert.ok(snapshots.every((snapshot) => snapshot.session_id === f.backend.sessionID));
          yield* Deferred.succeed(endedAgain, undefined);
          yield* TestClock.adjust("0 millis");
          assert.equal(active, 0);
          yield* Scope.close(scope, Exit.void);
          yield* Fiber.interrupt(observer);
          const reads = f.get.mock.calls.length;
          const sectionsRead = f.observeSections.mock.calls.length;
          yield* TestClock.adjust("10 seconds");
          assert.equal(subscriptions, 2);
          assert.equal(active, 0);
          assert.equal(f.get.mock.calls.length, reads);
          assert.equal(f.observeSections.mock.calls.length, sectionsRead);
        }),
      ).pipe(Effect.provide(TestClock.layer())),
    );
    assert.equal(f.submit.mock.calls.length, 0);
    assert.equal(f.interrupt.mock.calls.length, 0);
  });
