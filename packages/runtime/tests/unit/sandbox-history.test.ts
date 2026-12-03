import { axFixtureEnvironment, axFixtureTask } from "../helpers/ax-fixture.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Data, Effect, Fiber, Schema } from "effect";
import { NodeHttpClient } from "@effect/platform-node";
import { OpenCode, type OpenCodeClient } from "@opencode/client/effect";
import { SessionMessage } from "@opencode/schema/session-message";
import { SessionInbox } from "@opencode/schema/session-inbox";
import { Session } from "@opencode/schema/session";
import { test, vi } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import { CrewError } from "../../src/errors.ts";
import { sandboxServices } from "../../src/sandbox/services.ts";
import { historyKey, historyPageKey } from "../../src/sandbox/history.ts";
import { transcriptKey } from "../../src/opencode/worker-history.ts";
import { Ax } from "../../src/sandbox/ax.ts";
import type { Route } from "../../src/sandbox/assignments.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";

class MissingSession extends Data.TaggedError("SessionNotFoundError")<{
  sessionID: string;
  message: string;
}> {}
class InvalidRequest extends Data.TaggedError("InvalidRequestError")<{ message: string }> {}
const run = Effect.runPromise;
const long = "private full tool output ".repeat(2000);
const message = (n: number) =>
  Schema.decodeSync(SessionMessage.Assistant)({
    id: "msg_" + String(n).padStart(4, "0"),
    type: "assistant",
    agent: "abra",
    model: { providerID: "fixture", id: "fixture" },
    time: { created: n + 1 },
    content: [
      {
        type: "tool",
        id: "call_" + n,
        name: "unknown",
        time: { created: n + 1 },
        state: { status: "completed", input: {}, content: [{ type: "text", text: long }] },
      },
    ],
  });
async function fixture(
  t: { onTestFinished: (fn: () => void | Promise<void>) => void },
  count = 19,
) {
  const f = await retainedExecution();
  const route: Route = {
    name: "history",
    profile_uid: Id.AxProfileUid.make(randomUUID()),
    ax: axFixtureTask().ax,
    environment: axFixtureEnvironment,
    assignment: {
      issue_id: f.execution.issue_id,
      execution_id: f.execution.execution_id,
      generation: 0,
      actor_uid: Id.ActorUid.make(randomUUID()),
      session_id: Id.SessionId.make("ses_history"),
      prompt_id: Id.MessageId.make("msg_prompt"),
      role: "apply",
    },
  };
  const e = await run(
    f.records.commitOwned(f.execution, { sandbox_actor: { current: route, earlier: [] } }),
  );
  const services = sandboxServices(f.records);
  t.onTestFinished(() => run(services.close));
  const client: OpenCodeClient = await run(
    OpenCode.make({ baseUrl: "http://fixture.invalid" }).pipe(
      Effect.provide(NodeHttpClient.layerNodeHttp),
    ),
  );
  const info = Schema.decodeSync(Session.Info)({
    id: route.assignment.session_id,
    projectID: "global",
    cost: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    time: { created: 0, updated: 0 },
    location: { directory: "/workspace" },
  });
  const wireInfo = Schema.encodeSync(Session.Info)(info);
  vi.spyOn(client.session, "get").mockImplementation(({ sessionID }) =>
    Effect.succeed(Schema.decodeSync(Session.Info)({ ...wireInfo, id: sessionID })),
  );
  vi.spyOn(client.session, "active").mockReturnValue(Effect.succeed({}));
  vi.spyOn(client.session.inbox, "list").mockReturnValue(Effect.succeed([]));
  const messages = Array.from({ length: count }, (_, i) => message(count - i));
  const list = vi.spyOn(client.message, "list").mockImplementation(({ cursor, order }) => {
    if (cursor) assert.equal(order, undefined);
    else assert.equal(order, "desc");
    const offset = cursor ? Number(cursor) : 0;
    return Effect.succeed({
      data: messages.slice(offset, offset + 8),
      cursor: offset + 8 < messages.length ? { next: String(offset + 8) } : {},
    });
  });
  t.onTestFinished(() => {
    vi.restoreAllMocks();
  });
  return { ...f, e, route, services, client, list, messages };
}

test("AX history checkpoints survive restart, preserve full content, and page after retirement without native access", async (t) => {
  const f = await fixture(t, 19);
  const set = f.records.store.set.bind(f.records.store);
  let writes = 0;
  vi.spyOn(f.records.store, "set").mockImplementation((key, value) => {
    if (key.includes("/pages/") && ++writes === 2)
      return Effect.fail(new CrewError("STORAGE", "interrupted page"));
    return set(key, value);
  });
  await assert.rejects(
    run(f.services.evidence.archive.capture(f.route, f.client, true)),
    /interrupted page/,
  );
  await assert.rejects(
    run(f.services.evidence.archive.assertComplete(f.route)),
    /Complete worker history/,
  );
  const checkpoint = await run(f.records.store.get(historyKey(f.route)));
  assert.equal(
    Schema.decodeUnknownSync(Schema.Struct({ next: Schema.String }))(checkpoint).next,
    "8",
  );
  f.list.mockClear();
  const restarted = sandboxServices(f.records);
  t.onTestFinished(() => run(restarted.close));
  await run(restarted.evidence.archive.capture(f.route, f.client, true));
  assert.deepEqual(
    f.list.mock.calls.map(([query]) => query.cursor),
    [undefined, "8", "16", undefined],
  );
  assert.equal(await run(restarted.evidence.archive.assertComplete(f.route)), 19);
  const m = Schema.decodeUnknownSync(Schema.Struct({ pages: Schema.Array(Schema.String) }))(
    await run(f.records.store.get(historyKey(f.route))),
  );
  const raw = await run(f.records.store.get(historyPageKey(f.route, m.pages[0])));
  assert.ok(JSON.stringify(raw).includes(long));
  await run(
    restarted.resolver.replace(f.route, { ...f.route, stopped: "completed", retired: true }),
  );
  f.list.mockImplementation(() => Effect.die("must never wake"));
  const seen: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await run(
      restarted.evidence.history({
        issue_id: f.e.issue_id,
        session_id: f.route.assignment.session_id,
        cursor,
      }),
    );
    assert.equal(page?.source, "retained");
    assert.ok(page!.messages.length <= 8);
    assert.ok(page!.messages.every((message) => message.limited));
    seen.push(...page!.messages.map((message) => message.id));
    cursor = page!.older;
  } while (cursor);
  assert.equal(new Set(seen).size, 19);
  assert.equal(seen.length, 19);
});

test("provisional, foreign, corrupt and resumed archives cannot authorize retirement", async (t) => {
  const f = await fixture(t);
  await run(f.services.evidence.archive.capture(f.route, f.client));
  await assert.rejects(
    run(f.services.evidence.archive.assertComplete(f.route)),
    /Complete worker history/,
  );
  await run(f.services.evidence.archive.capture(f.route, f.client, true));
  await assert.rejects(
    run(
      f.services.evidence.archive.assertComplete({
        ...f.route,
        assignment: { ...f.route.assignment, actor_uid: Id.ActorUid.make(randomUUID()) },
      }),
    ),
    /assignment changed/,
  );
  await run(f.services.evidence.archive.invalidate(f.route));
  await assert.rejects(
    run(f.services.evidence.archive.assertComplete(f.route)),
    /Complete worker history/,
  );
  await run(f.services.evidence.archive.capture(f.route, f.client, true));
  const m = Schema.decodeUnknownSync(Schema.Struct({ pages: Schema.Array(Schema.String) }))(
    await run(f.records.store.get(historyKey(f.route))),
  );
  await run(f.records.store.set(historyPageKey(f.route, m.pages[1]), []));
  await assert.rejects(
    run(f.services.evidence.archive.assertComplete(f.route)),
    /Complete worker history/,
  );
});

test("native changes during final pagination refuse a receipt and pending work is stopped first", async (t) => {
  const f = await fixture(t);
  let reads = 0;
  const old = f.list.getMockImplementation()!;
  f.list.mockImplementation((query) => {
    if (++reads === 4) return Effect.succeed({ data: [message(999)], cursor: {} });
    return old(query);
  });
  await assert.rejects(
    run(f.services.evidence.archive.capture(f.route, f.client, true)),
    /changed during final capture/,
  );
  await assert.rejects(
    run(f.services.evidence.archive.assertComplete(f.route)),
    /Complete worker history/,
  );
  vi.mocked(f.client.session.active).mockReturnValue(
    Effect.succeed({ [f.route.assignment.session_id]: { type: "running" } }),
  );
  vi.spyOn(f.client.session, "interrupt").mockReturnValue(Effect.succeed({ interrupted: true }));
  vi.spyOn(f.client.experimental.session, "wait").mockReturnValue(Effect.void);
  await assert.rejects(
    run(f.services.evidence.archive.capture(f.route, f.client, true)),
    /confirmed native stop/,
  );
  assert.equal(vi.mocked(f.client.session.interrupt).mock.calls.length, 1);
  vi.mocked(f.client.session.active).mockReturnValue(Effect.succeed({}));
  const pending = Schema.decodeSync(SessionInbox.User)({
    type: "user",
    id: "msg_pending",
    sessionID: f.route.assignment.session_id,
    delivery: "queue",
    payload: { text: "must be cancelled before capture" },
    time: { created: 0 },
  });
  vi.mocked(f.client.session.inbox.list).mockReturnValueOnce(Effect.succeed([pending]));
  const cancel = vi.spyOn(f.client.session.inbox, "cancel").mockReturnValue(Effect.void);
  f.list.mockImplementation(old);
  await run(f.services.evidence.archive.capture(f.route, f.client, true));
  assert.deepEqual(cancel.mock.calls, [
    [{ sessionID: f.route.assignment.session_id, inboxID: pending.id }],
  ]);
  assert.equal(vi.mocked(f.client.session.interrupt).mock.calls.length, 2);
});

test("failed capture still suspends; shared-actor retirement recovers every session before deletion", async (t) => {
  const f = await fixture(t);
  const earlier: Route = {
    ...f.route,
    assignment: {
      ...f.route.assignment,
      session_id: Id.SessionId.make("ses_explore"),
      prompt_id: Id.MessageId.make("msg_explore"),
      role: "explore",
    },
    stopped: "completed",
    retired: true,
  };
  await run(
    f.records.commitOwned(f.e, { sandbox_actor: { earlier: [earlier], current: f.route } }),
  );
  const native = vi
    .spyOn(Ax.prototype, "withClient")
    .mockImplementation(() => Effect.fail(new CrewError("OFFLINE", "archive unavailable")));
  const suspend = vi.spyOn(Ax.prototype, "suspend").mockResolvedValue(undefined);
  const resume = vi.spyOn(Ax.prototype, "resume").mockResolvedValue(undefined);
  const retire = vi.spyOn(Ax.prototype, "retire").mockResolvedValue(undefined);
  await run(f.services.lifecycle.stop(f.route, "completed"));
  assert.equal(suspend.mock.calls.length, 1);
  const e = (await run(f.records.execution(f.e.issue_id)))!;
  await assert.rejects(run(f.services.lifecycle.retire(e)), /archive unavailable/);
  assert.equal(retire.mock.calls.length, 0);
  assert.equal(suspend.mock.calls.length, 2);
  native.mockImplementation((_actor, use) => use(f.client));
  await run(f.services.lifecycle.retire(e));
  assert.ok(resume.mock.calls.length >= 2);
  assert.equal(retire.mock.calls.length, 1);
  assert.equal(
    await run(f.services.evidence.archive.assertComplete({ ...earlier, retired: true })),
    19,
  );
});

test("legacy excerpts remain readable but missing archives and unavailable sessions are distinct", async (t) => {
  const f = await fixture(t, 0);
  await run(f.services.resolver.replace(f.route, { ...f.route, stopped: "paused" }));
  const stopped = { ...f.route, stopped: "paused" as const };
  await run(
    f.records.store.set(transcriptKey(f.route.assignment.session_id), {
      session_id: f.route.assignment.session_id,
      observed_at: Id.timestampAt(0),
      source: "retained",
      messages: [],
    }),
  );
  assert.equal(
    (
      await run(
        f.services.evidence.history({
          issue_id: f.e.issue_id,
          session_id: f.route.assignment.session_id,
        }),
      )
    )?.source,
    "retained",
  );
  await assert.rejects(
    run(f.services.evidence.archive.assertComplete(stopped)),
    /Complete worker history/,
  );
  vi.mocked(f.client.session.get).mockReturnValue(
    Effect.fail(new InvalidRequest({ message: "offline" })),
  );
  await assert.rejects(
    run(f.services.evidence.archive.capture(stopped, f.client, true)),
    /offline/,
  );
  vi.mocked(f.client.session.get).mockReturnValue(
    Effect.fail(
      new MissingSession({ sessionID: f.route.assignment.session_id, message: "not found" }),
    ),
  );
  await assert.rejects(
    run(f.services.evidence.archive.capture(stopped, f.client, true)),
    /Complete worker history/,
  );
  await run(
    f.records.commitOwned(f.e, {
      session_intent: {
        id: stopped.assignment.session_id,
        prompt: stopped.assignment.prompt_id,
        role: "apply",
      },
    }),
  );
  await run(f.services.evidence.archive.capture(stopped, f.client, true));
  assert.equal(await run(f.services.evidence.archive.assertComplete(stopped)), 0);
  await run(
    f.records.commitOwned(f.e, {
      session_intent: {
        id: stopped.assignment.session_id,
        prompt: stopped.assignment.prompt_id,
        role: "apply",
        native_started: true,
      },
    }),
  );
  await assert.rejects(
    run(f.services.evidence.archive.capture(stopped, f.client, true)),
    /Complete worker history/,
  );
  await assert.rejects(
    run(f.services.evidence.archive.assertComplete(stopped)),
    /Complete worker history/,
  );
});

test("resume invalidates the receipt before requesting native continuation", async (t) => {
  const f = await fixture(t);
  vi.spyOn(Ax.prototype, "assertQualifiedEndpoints").mockResolvedValue(undefined);
  await run(f.services.evidence.archive.capture(f.route, f.client, true));
  const paused = { ...f.route, stopped: "paused" as const };
  await run(f.services.resolver.replace(f.route, paused));
  vi.spyOn(Ax.prototype, "resume").mockImplementation(async () => {
    await assert.rejects(
      run(f.services.evidence.archive.assertComplete(paused)),
      /Complete worker history/,
    );
    throw new CrewError("OFFLINE", "resume failed after invalidation");
  });
  await assert.rejects(
    run(
      f.services.lifecycle.resume(
        { ...f.e, prompt_id: f.route.assignment.prompt_id },
        f.route.assignment.session_id,
      ),
    ),
    /resume failed after invalidation/,
  );
  await assert.rejects(
    run(f.services.evidence.archive.assertComplete(paused)),
    /Complete worker history/,
  );
});

test("an unqualified cutover blocks managed resume before archive invalidation or Task mutation", async (t) => {
  const f = await fixture(t);
  await run(f.services.evidence.archive.capture(f.route, f.client, true));
  const paused = { ...f.route, stopped: "paused" as const };
  await run(f.services.resolver.replace(f.route, paused));
  vi.spyOn(Ax.prototype, "assertQualifiedEndpoints").mockRejectedValue(
    new CrewError("AX_PROFILE_UNQUALIFIED", "Qualify the enrolled endpoints"),
  );
  const resume = vi.spyOn(Ax.prototype, "resume").mockResolvedValue(undefined);
  await assert.rejects(
    run(
      f.services.lifecycle.resume(
        { ...f.e, prompt_id: f.route.assignment.prompt_id },
        f.route.assignment.session_id,
      ),
    ),
    /Qualify the enrolled endpoints/,
  );
  assert.equal(resume.mock.calls.length, 0);
  await run(f.services.evidence.archive.assertComplete(paused));
});

test("a failed first archive page does not hide a legacy retained excerpt", async (t) => {
  const f = await fixture(t);
  const stopped = { ...f.route, stopped: "completed" as const };
  await run(f.services.resolver.replace(f.route, stopped));
  await run(
    f.records.store.set(transcriptKey(stopped.assignment.session_id), {
      session_id: stopped.assignment.session_id,
      observed_at: Id.timestampAt(0),
      source: "retained",
      messages: [
        {
          id: "msg_legacy",
          role: "assistant",
          text: "Existing retained excerpt",
          at: Id.timestampAt(0),
          limited: false,
        },
      ],
    }),
  );
  const set = f.records.store.set.bind(f.records.store);
  vi.spyOn(f.records.store, "set").mockImplementation((key, value) =>
    key.includes("/pages/")
      ? Effect.fail(new CrewError("STORAGE", "first page failed"))
      : set(key, value),
  );
  await assert.rejects(
    run(f.services.evidence.archive.capture(stopped, f.client, true)),
    /first page failed/,
  );
  const history = await run(
    f.services.evidence.history({
      issue_id: f.e.issue_id,
      session_id: stopped.assignment.session_id,
    }),
  );
  assert.equal(history?.messages[0].text, "Existing retained excerpt");
  await assert.rejects(
    run(f.services.evidence.archive.assertComplete(stopped)),
    /Complete worker history/,
  );
});

test("pause preserves an in-flight native prompt and cannot mint a final receipt", async (t) => {
  const f = await fixture(t);
  vi.mocked(f.client.session.active).mockReturnValue(
    Effect.succeed({ [f.route.assignment.session_id]: { type: "running" } }),
  );
  const interrupt = vi
    .spyOn(f.client.session, "interrupt")
    .mockReturnValue(Effect.succeed({ interrupted: true }));
  const cancel = vi.spyOn(f.client.session.inbox, "cancel").mockReturnValue(Effect.void);
  vi.spyOn(Ax.prototype, "withClient").mockImplementation((_resource, use) => use(f.client));
  const suspend = vi.spyOn(Ax.prototype, "suspend").mockResolvedValue(undefined);
  await run(f.services.lifecycle.stop(f.route, "paused"));
  assert.equal(suspend.mock.calls.length, 1);
  assert.equal(interrupt.mock.calls.length, 0);
  assert.equal(cancel.mock.calls.length, 0);
  const stopped = { ...f.route, stopped: "paused" as const };
  await assert.rejects(
    run(f.services.evidence.archive.assertComplete(stopped)),
    /Complete worker history/,
  );
  const page = await run(
    f.services.evidence.history({
      issue_id: f.e.issue_id,
      session_id: stopped.assignment.session_id,
    }),
  );
  assert.equal(page?.archive_complete, false);
  assert.ok(page!.messages.length > 0);
});

test("an evidence storage failure after ownership validation still permits suspension", async (t) => {
  const f = await fixture(t);
  vi.spyOn(f.services.evidence, "retain").mockReturnValue(
    Effect.fail(new CrewError("STORAGE", "Evidence store unavailable")),
  );
  const suspend = vi.spyOn(Ax.prototype, "suspend").mockResolvedValue(undefined);
  await run(f.services.lifecycle.stop(f.route, "completed"));
  assert.equal(suspend.mock.calls.length, 1);
  const stopped = { ...f.route, stopped: "completed" as const };
  assert.equal(
    (await run(f.services.resolver.route(stopped.assignment.session_id)))?.stopped,
    "completed",
  );
  await assert.rejects(
    run(f.services.evidence.archive.assertComplete(stopped)),
    /Complete worker history/,
  );
});

test("a final capture cannot restore a seal invalidated during native confirmation", async (t) => {
  const f = await fixture(t);
  const list = f.list.getMockImplementation()!;
  let reads = 0;
  f.list.mockImplementation((query) => {
    const result = list(query);
    return ++reads === 4
      ? f.services.evidence.archive.invalidate(f.route).pipe(Effect.orDie, Effect.andThen(result))
      : result;
  });
  await assert.rejects(
    run(f.services.evidence.archive.capture(f.route, f.client, true)),
    /capture was superseded/,
  );
  await assert.rejects(
    run(f.services.evidence.archive.assertComplete(f.route)),
    /Complete worker history/,
  );
});

test("retirement interruption waits for pending resume before suspending the original Task", async (t) => {
  const f = await fixture(t);
  await run(f.services.resolver.replace(f.route, { ...f.route, stopped: "completed" }));
  const e = (await run(f.records.execution(f.e.issue_id)))!;
  let started!: () => void;
  let finish!: () => void;
  const starting = new Promise<void>((resolve) => {
    started = resolve;
  });
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let running = false;
  const suspend = vi.spyOn(Ax.prototype, "suspend").mockImplementation(async () => {
    running = false;
  });
  const resume = vi.spyOn(Ax.prototype, "resume").mockImplementation(async () => {
    started();
    await pending;
    running = true;
  });
  const retire = vi.spyOn(Ax.prototype, "retire").mockResolvedValue(undefined);
  const fiber = Effect.runFork(f.services.lifecycle.retire(e));
  await starting;
  fiber.interruptUnsafe();
  finish();
  await run(Fiber.await(fiber));
  assert.equal(running, false);
  assert.equal(resume.mock.calls.length, 1);
  assert.equal(suspend.mock.calls.length, 1);
  assert.equal(retire.mock.calls.length, 0);
  assert.ok((await run(f.records.execution(e.issue_id)))?.sandbox_actor);
});

test("retirement suspends after a capture defect and preserves custody after release failure", async (t) => {
  const f = await fixture(t);
  await run(f.services.resolver.replace(f.route, { ...f.route, stopped: "completed" }));
  const e = (await run(f.records.execution(f.e.issue_id)))!;
  vi.spyOn(Ax.prototype, "resume").mockResolvedValue(undefined);
  vi.spyOn(Ax.prototype, "withClient").mockImplementation(() =>
    Effect.die(new Error("capture defect")),
  );
  const suspend = vi.spyOn(Ax.prototype, "suspend").mockResolvedValue(undefined);
  const retire = vi.spyOn(Ax.prototype, "retire").mockResolvedValue(undefined);
  await assert.rejects(run(f.services.lifecycle.retire(e)), /capture defect/);
  assert.equal(suspend.mock.calls.length, 1);
  suspend.mockRejectedValue(new CrewError("AX_OPERATION_UNCERTAIN", "suspension reply lost"));
  await assert.rejects(run(f.services.lifecycle.retire(e)));
  assert.equal(retire.mock.calls.length, 0);
  assert.ok((await run(f.records.execution(e.issue_id)))?.sandbox_actor);
});
