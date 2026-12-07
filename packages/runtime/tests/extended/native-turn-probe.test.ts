import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect, Schema, Stream } from "effect";
import { test } from "vite-plus/test";
import { EventLog } from "@opencode/schema/event-log";
import { Event } from "@opencode/schema/event";
import { SessionMessage } from "@opencode/schema/session-message";
import { makeClient } from "../../src/opencode/client.ts";
import { observePromptAdmissions, observeSession } from "../../src/opencode/session-observer.ts";
import { MemoryStore } from "../helpers/fixture-storage.ts";
import { run } from "../effects.ts";
import { startNativeHarness } from "../e2e/native-harness.ts";
import { eventually } from "../e2e/native-timing.ts";
import { nativeLogTrace } from "../helpers/native-log-trace.ts";
import { MessageId, SessionId } from "@abracode/contracts/identities";

test(
  "the pinned central log is compared with input-specific observations across cancellation and restart",
  { timeout: 180000 },
  async (t) => {
    const h = await startNativeHarness(t, { journey: "native-turn-probe" });
    const sessionID = SessionId.make(h.supervisor.id);
    const connect = () =>
      run(
        makeClient({
          url: `http://127.0.0.1:${h.port}`,
          auth: { type: "basic", username: "opencode", password: h.password },
        }),
      );
    let client = await connect();
    const isWatermark = Schema.is(EventLog.Synced);
    const log = (after?: number, follow = true) =>
      run(
        client.experimental.session
          .log({ sessionID, follow, ...(after !== undefined && { after: Event.Seq.make(after) }) })
          .pipe(
            Stream.takeUntil(isWatermark),
            Stream.take(256),
            Stream.runCollect,
            Effect.timeout("10 seconds"),
          ),
      ).then((chunk) => Array.from(chunk));
    const input = (text: string) => ({ id: SessionMessage.ID.create(), text });
    const assignment = input("Abra native turn probe: hold this native turn");
    const steered = input("controller-steering-native-marker follow-up");
    const cancelled = input("controller-cancel-native-marker should never be delivered");
    const interrupted = input("Abra native turn probe: interrupt this native turn");
    const store = new MemoryStore();
    const admissions = () =>
      run(
        observePromptAdmissions(
          client.session,
          client,
          sessionID,
          [assignment, steered, cancelled].map(({ id, text }) => ({
            prompt_id: MessageId.make(id),
            prompt: text,
          })),
        ),
      ).then(Object.fromEntries);
    const assignmentObservation = (id: SessionMessage.ID) =>
      run(observeSession(client.session, store, client, sessionID, MessageId.make(id)));
    const watermark = (await log()).findLast(isWatermark);
    assert.ok(watermark && isWatermark(watermark));
    assert.equal(watermark.aggregateID, sessionID);
    const before = watermark.seq;
    assert.ok(before !== undefined);
    const stopLive = new AbortController();
    t.onTestFinished(() => stopLive.abort());
    const liveStream = h.client.experimental.session
      .log({ sessionID, after: before, follow: true }, { signal: stopLive.signal })
      [Symbol.asyncIterator]();
    const start = await liveStream.next();
    assert.ok(!start.done && isWatermark(start.value));
    const live: Array<{ type: string; seq?: number }> = [];
    const collect = (async () => {
      try {
        for (let n = 0; n < 128; n++) {
          const event = await liveStream.next();
          if (event.done) break;
          live.push({
            type: event.value.type,
            seq: "durable" in event.value ? event.value.durable?.seq : undefined,
          });
        }
      } catch (error) {
        if (!stopLive.signal.aborted) throw error;
      }
    })();
    h.mock.streamProof.text = true;
    // Lose the response at the caller boundary after the original request has been accepted.
    await assert.rejects(
      h.client.session.prompt({ sessionID, ...assignment }).then(() => {
        throw Error("Injected acknowledgement loss");
      }),
      /Injected acknowledgement loss/,
    );
    await eventually(() => Promise.resolve(h.mock.releaseStreamProof.text));
    await h.client.session.prompt({ sessionID, ...steered, delivery: "steer" });
    await h.client.session.prompt({ sessionID, ...cancelled, delivery: "queue" });
    await h.client.session.inbox.cancel({ sessionID, inboxID: cancelled.id });
    const waiting = await admissions();
    h.mock.releaseStreamProof.text?.();
    await h.client.experimental.session.wait({ sessionID });
    const completed = await admissions();
    const assigned = await assignmentObservation(assignment.id);
    const following = await assignmentObservation(steered.id);
    const events = (await log(before)).filter((event) => !isWatermark(event));
    console.info("Native window and live delivery", {
      before,
      replay: events.length,
      bounded: (await log(before, false)).map(({ type }) => type),
      live,
    });
    stopLive.abort();
    await collect;
    const raw = await fetch(
      `http://127.0.0.1:${h.port}/api/experimental/session/${sessionID}/log?after=${before}&follow=false`,
      {
        headers: {
          authorization: `Basic ${Buffer.from("opencode:" + h.password).toString("base64")}`,
        },
        signal: AbortSignal.timeout(2000),
      },
    );
    const text = await raw.text();
    console.info("Native SSE envelope", {
      status: raw.status,
      types: [...text.matchAll(/"type":"([^"]+)"/g)].map((match) => match[1]),
    });
    const replay = await nativeLogTrace(client, sessionID, before).pipe(Effect.runPromise);
    assert.ok(replay.watermark !== undefined && replay.watermark > before);
    if (replay.continuous) {
      for (const { id, text } of [assignment, steered, cancelled]) {
        const enqueue = events.find(
          (event) => event.type === "session.inbox.enqueued" && event.data.inboxID === id,
        );
        assert.ok(enqueue?.type === "session.inbox.enqueued" && enqueue.data.item.type === "user");
        assert.equal(enqueue.data.item.payload.text, text);
        assert.equal(enqueue.data.item.payload.files?.length ?? 0, 0);
      }
    }
    assert.equal(completed[assignment.id], "consumed");
    assert.equal(completed[steered.id], "consumed");
    assert.equal(completed[cancelled.id], "absent");
    assert.ok(assigned.assignment?.completion);
    await assert.rejects(
      run(
        observePromptAdmissions(client.session, client, sessionID, [
          { prompt_id: MessageId.make(assignment.id), prompt: "rebinding the original" },
        ]),
      ),
      { code: "MESSAGE_REBIND" },
    );

    const last = replay.watermark;
    delete h.mock.releaseStreamProof.text;
    h.mock.streamProof.text = true;
    await h.client.session.prompt({ sessionID, ...interrupted });
    const release = await eventually(() => Promise.resolve(h.mock.releaseStreamProof.text));
    await h.client.session.interrupt({ sessionID });
    release();
    await h.client.experimental.session.wait({ sessionID });
    const interruptedEvents = (await log(last)).filter((event) => !isWatermark(event));

    const stopped = await assignmentObservation(interrupted.id);
    await h.restart(5000);
    client = await connect();
    const reconnected = (await log(before)).filter((event) => !isWatermark(event));
    assert.deepEqual(
      reconnected.slice(0, events.length).map((event) => event.id),
      events.map((event) => event.id),
    );
    const resumedWithoutInput = await Effect.runPromise(nativeLogTrace(client, sessionID, last));
    assert.ok(resumedWithoutInput.watermark !== undefined && resumedWithoutInput.watermark >= last);
    const future = await Effect.runPromise(
      nativeLogTrace(client, sessionID, resumedWithoutInput.watermark + 1),
    );
    assert.equal(future.continuous, false);

    const destination = process.env.ABRACODE_TURN_TRACE;
    if (destination) {
      await mkdir(destination, { recursive: true, mode: 0o700 });
      const trace = (entry: (typeof events)[number]) => ({
        type: entry.type,
        seq: "durable" in entry ? entry.durable?.seq : undefined,
        ...("data" in entry && "inboxID" in entry.data && { message: entry.data.inboxID }),
      });
      await writeFile(
        join(destination, "central.json"),
        JSON.stringify(
          {
            connection: "central",
            session: sessionID,
            inputs: [assignment, steered, cancelled, interrupted],
            waiting,
            completed,
            assigned: assigned.assignment,
            following: following.assignment,
            stopped: stopped.assignment,
            events: events.map(trace),
            interruption: interruptedEvents.map(trace),
            restarted: reconnected.length,
            replay,
            resumedWithoutInput,
            future,
            live,
            rawSSE: [...text.matchAll(/"type":"([^"]+)"/g)].map((match) => match[1]),
            sameTurn: assigned.assignment?.completion?.id === following.assignment?.completion?.id,
          },
          null,
          2,
        ) + "\n",
        { mode: 0o600 },
      );
    }
  },
);
