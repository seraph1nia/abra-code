import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Schedule, Schema } from "effect";
import { Session } from "@opencode/schema/session";
import { SessionMessage } from "@opencode/schema/session-message";
import { test, vi } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import { CrewError } from "../../src/errors.ts";
import { Substrate } from "../../src/sandbox/substrate.ts";
import { sandboxServices } from "../../src/sandbox/services.ts";
import { nativeDomain } from "../../src/opencode/native-call.ts";
import { Records } from "../../src/storage/store.ts";
import { FileLocks } from "../../src/storage/lock.ts";
import { Coordination } from "../../src/workflow/coordination.ts";
import { historyKey, historyPageKey } from "../../src/sandbox/history.ts";
import type { Route } from "../../src/sandbox/assignments.ts";
import { FileStore } from "../helpers/file-store.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { removeFixture } from "../helpers/resources.ts";

const state = process.env.ABRA_SANDBOX_STATE;
const template = process.env.ABRA_WORKER_TEMPLATE;
test.skipIf(!state || !template)(
  "native history survives failed page capture, durable restart and actor retirement",
  { timeout: 180000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "abra-native-history-"));
    t.onTestFinished(() => removeFixture(root));
    const environment = {
      mode: "substrate" as const,
      state_directory: Id.AbsolutePath.make(state!),
      template: template!,
      api_port: Number(process.env.ABRA_API_PORT ?? 18443),
      router_port: Number(process.env.ABRA_ROUTER_PORT ?? 18444),
    };
    const substrate = new Substrate(environment);
    t.onTestFinished(() => substrate.close());
    const actor = await substrate.provision({ history_acceptance: randomUUID() }, {}, true);
    t.onTestFinished(() => substrate.retire(actor));
    await substrate.resume(actor);
    const makeRecords = () =>
      new Records(
        new FileStore(join(root, "store")),
        new Coordination(new FileLocks(Id.AbsolutePath.make(join(root, "locks")))),
      );
    const records = makeRecords();
    const fixture = await retainedExecution();
    let session_id = Id.SessionId.make("ses_" + randomUUID().replaceAll("-", ""));
    let route: Route = {
      environment,
      name: actor.name,
      template_uid: actor.template_uid,
      assignment: {
        issue_id: fixture.execution.issue_id,
        execution_id: fixture.execution.execution_id,
        generation: 0,
        actor_uid: actor.uid,
        role: "apply",
        session_id,
        prompt_id: Id.MessageId.make("msg_history"),
      },
    };
    const execution = await Effect.runPromise(
      records.create({ ...fixture.execution, sandbox_actor: { current: route, earlier: [] } }),
    );
    let workers = sandboxServices(records);
    t.onTestFinished(() => Effect.runPromise(workers.close));
    const text = "full native tool evidence ".repeat(3000);
    await Effect.runPromise(
      substrate.withClient(actor, (client) =>
        Effect.gen(function* () {
          const info = yield* nativeDomain(client.session)
            .create({
              location: { directory: Id.AbsolutePath.make("/workspace") },
            })
            .pipe(
              Effect.retry({ times: 20, schedule: Schedule.spaced("300 millis") }),
              Effect.tapError((error) =>
                Effect.logError("History fixture session creation failed", error.code),
              ),
            );
          yield* Effect.logInfo("History fixture session ready");
          const messages = Array.from({ length: 20 }, (_, i) =>
            Schema.decodeSync(SessionMessage.Assistant)({
              id: "msg_history" + String(i).padStart(4, "0"),
              type: "assistant",
              agent: "probe",
              model: { providerID: "fixture", id: "fixture" },
              time: { created: 1000 + i, completed: 2000 + i },
              content: [
                { type: "text", text: "Message " + i },
                {
                  type: "tool",
                  id: "call_" + i,
                  name: "unknown",
                  time: { created: 1000 + i },
                  state: { status: "completed", input: {}, content: [{ type: "text", text }] },
                },
              ],
            }),
          );
          const encodedInfo = yield* Schema.encodeEffect(Session.Info)(info).pipe(
            Effect.mapError(CrewError.from),
          );
          const importedInfo = yield* Schema.decodeEffect(Session.Info)({
            ...encodedInfo,
            id: session_id,
          }).pipe(Effect.mapError(CrewError.from));
          const imported = yield* nativeDomain(client.experimental.session)
            .import({
              info: importedInfo,
              messages,
              location: { directory: Id.AbsolutePath.make("/workspace") },
            })
            .pipe(
              Effect.tapError((error) =>
                Effect.logError("History fixture import failed", error.code),
              ),
            );
          session_id = imported.id;
          route = { ...route, assignment: { ...route.assignment, session_id } };
          yield* records.commitOwned(execution, { sandbox_actor: { current: route, earlier: [] } });
          assert.equal(
            (yield* nativeDomain(client.message).list({
              sessionID: session_id,
              limit: 8,
              order: "desc",
            })).data.length,
            8,
          );
          yield* Effect.logInfo("History fixture messages imported");
          const set = records.store.set.bind(records.store);
          let pages = 0;
          const interrupt = vi
            .spyOn(records.store, "set")
            .mockImplementation((key, value) =>
              key.includes("/pages/") && ++pages === 2
                ? Effect.fail(new CrewError("STORAGE", "native archive interruption"))
                : set(key, value),
            );
          const failed = yield* workers.evidence.archive
            .capture(route, client, true)
            .pipe(Effect.result);
          assert.equal(failed._tag, "Failure");
          if (failed._tag === "Failure") assert.equal(failed.failure.code, "STORAGE");
          interrupt.mockRestore();
        }),
      ),
    );
    await Effect.runPromise(workers.close);
    workers = sandboxServices(makeRecords());
    await Effect.runPromise(
      substrate.withClient(actor, (client) =>
        workers.evidence.archive.capture(route, client, true),
      ),
    );
    assert.equal(await Effect.runPromise(workers.evidence.archive.assertComplete(route)), 20);
    const manifest = Schema.decodeUnknownSync(
      Schema.Struct({ pages: Schema.Array(Schema.String) }),
    )(await Effect.runPromise(workers.resolver.records.store.get(historyKey(route))));
    const raw = JSON.stringify(
      await Effect.runPromise(
        workers.resolver.records.store.get(historyPageKey(route, manifest.pages[0])),
      ),
    );
    assert.ok(raw.includes(text));
    await substrate.suspend(actor);
    await Effect.runPromise(workers.resolver.replace(route, { ...route, stopped: "completed" }));
    const stoppedExecution = (await Effect.runPromise(
      workers.resolver.records.execution(execution.issue_id),
    ))!;
    await Effect.runPromise(workers.lifecycle.retire(stoppedExecution));
    await Effect.runPromise(workers.close);
    workers = sandboxServices(makeRecords());
    const seen = new Set<string>();
    let cursor: string | undefined;
    let pageCount = 0;
    do {
      const page = await Effect.runPromise(
        workers.evidence.history({ issue_id: execution.issue_id, session_id, cursor }),
      );
      assert.equal(page?.source, "retained");
      assert.ok(page!.messages.length <= 8);
      for (const message of page!.messages) {
        assert.ok(!seen.has(message.id));
        assert.ok(message.limited);
        seen.add(message.id);
      }
      cursor = page!.older;
      pageCount++;
    } while (cursor);
    assert.equal(seen.size, 20);
    // The pinned native cursor may finish with an empty terminal page.
    assert.ok(pageCount >= 3);
    // A read after physical deletion could not have succeeded through a native fallback.
    assert.equal(
      (await substrate.listActorStates()).some((a) => a.uid === actor.uid),
      false,
    );
    const evidence = process.env.ABRACODE_TEST_EVIDENCE_DIR;
    if (evidence) {
      await mkdir(evidence, { recursive: true });
      await writeFile(
        join(evidence, "native-history.json"),
        JSON.stringify({
          actor_uid: actor.uid,
          session_id,
          native_messages: seen.size,
          pages: pageCount,
          full_tool_bytes: Buffer.byteLength(text),
          full_tool_sha256: createHash("sha256").update(text).digest("hex"),
          resumed_after_page_failure: true,
          retired: true,
          durable_reopen: true,
        }) + "\n",
      );
      assert.ok(
        (await readFile(join(evidence, "native-history.json"), "utf8")).includes("durable_reopen"),
      );
    }
  },
);
