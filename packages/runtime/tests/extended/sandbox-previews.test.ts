import { inspectorUrl } from "../helpers/inspector-url.ts";
import { nativeEnvironment } from "../helpers/native-environment.ts";
import { replaceNativeActor } from "../helpers/native-actor-replacement.ts";
import { Ax } from "../../src/sandbox/ax.ts";
import { TaskState } from "@abracode/ax/protocol/pkg/apis/v1alpha1/task_pb";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test, vi } from "vite-plus/test";
import { Effect, Schedule, Schema } from "effect";
import { ConfigurationSnapshotSchema } from "../../src/config/snapshot.ts";
import * as Id from "@abracode/contracts/identities";
import { sandboxServices } from "../../src/sandbox/services.ts";
import type { Route } from "../../src/sandbox/assignments.ts";
import { nativeDomain } from "../../src/opencode/native-call.ts";
import { actorLocation } from "../../src/sandbox/workspace.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { workspaceBrowserFixture } from "../helpers/workspace-browser.ts";
import { previewAppSource } from "../helpers/preview-app.ts";
import { request } from "node:http";
import { fork } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { PreviewStatus } from "@abracode/contracts/web/preview";
import type { Execution } from "../../src/domain.ts";

const state = process.env.ABRA_CODING_ENVIRONMENT ? nativeEnvironment().state_directory : undefined;
const template = process.env.ABRA_CODING_ENVIRONMENT;
test.skipIf(!state || !template)(
  "four native same-port previews hot reload and respect writer lifecycle",
  { timeout: 180000 },
  async (t) => {
    const environment = { ...nativeEnvironment(), preview_port: 3000 };
    const substrate = new Ax(environment);
    // oxlint-disable-next-line typescript/unbound-method -- Called below with the original Substrate receiver.
    const preflight = Ax.prototype.assertRunning;
    const preflightFailures: { code: string; milliseconds: number }[] = [];
    const preflightProbe = vi
      .spyOn(Ax.prototype, "assertRunning")
      .mockImplementation(async function (this: Ax, actor) {
        const started = Date.now();
        try {
          return await preflight.call(this, actor);
        } catch (error) {
          preflightFailures.push({
            code: error instanceof Error && "code" in error ? String(error.code) : "unknown",
            milliseconds: Date.now() - started,
          });
          throw error;
        }
      });
    t.onTestFinished(() => {
      preflightProbe.mockRestore();
    });
    t.onTestFinished(async () => substrate.close());
    const f = await retainedExecution();
    let workers = sandboxServices(f.records);
    const actors: Awaited<ReturnType<Ax["provision"]>>[] = [];
    const identities: { preview_acceptance: string }[] = [];
    const web = await workspaceBrowserFixture();
    const routes: Route[] = [];
    const controller = async (execution: Execution) => {
      const child = fork(
        fileURLToPath(new URL("../helpers/preview-controller.ts", import.meta.url)),
        { execArgv: ["--import", "tsx"], stdio: ["ignore", "ignore", "inherit", "ipc"] },
      );
      const stop = async () => {
        if (child.exitCode !== null || child.signalCode !== null) return;
        const exit = once(child, "exit");
        const force = setTimeout(() => child.kill("SIGKILL"), 3000);
        child.kill("SIGTERM");
        try {
          await exit;
        } finally {
          clearTimeout(force);
        }
      };
      t.onTestFinished(stop);
      const result = once(child, "message");
      child.send(execution);
      return { status: Schema.decodeUnknownSync(PreviewStatus)((await result)[0]), stop };
    };
    const call = (url: string) =>
      new Promise<number>((resolve, reject) => {
        const parsed = new URL(url);
        const req = request(
          {
            hostname: "127.0.0.1",
            port: parsed.port,
            path: parsed.pathname,
            headers: { host: parsed.host },
          },
          (res) => {
            res.resume();
            resolve(res.statusCode!);
          },
        );
        req.on("error", reject);
        req.end();
      });
    try {
      // Native workers can host multiple Tasks. The four live, independent apps
      // below prove concurrent capacity; pod count is not an actor-slot count.
      const pods = await substrate.listWorkerPods();
      assert.ok(
        pods.some((p) => p.status === "ready"),
        "Insufficient evidence: the native worker pool has no ready worker",
      );
      for (let i = 0; i < 4; i++) {
        const identity = { preview_acceptance: randomUUID() };
        identities.push(identity);
        const actor = await substrate.provision(identity, {}, "commands");
        actors.push(actor);
        await substrate.resume(actor);
        const issue = Id.IssueId.make(i === 0 ? "abra-web" : "preview-" + i);
        const session = Id.SessionId.make("ses_preview" + i);
        const prompt = Id.MessageId.make("msg_preview" + i);
        const execution = Id.ExecutionId.make("preview-execution-" + i);
        const route: Route = {
          environment,
          name: actor.name,
          profile_uid: actor.profile_uid,
          ...(actor.ax && { ax: actor.ax }),
          assignment: {
            browser_layout: "external-v1" as const,
            issue_id: issue,
            execution_id: execution,
            generation: 0,
            actor_uid: actor.uid,
            session_id: session,
            prompt_id: prompt,
            role: "apply",
          },
        };
        routes.push(route);
        await Effect.runPromise(
          f.records.create({
            ...f.execution,
            issue_id: issue,
            execution_id: execution,
            prompt_id: prompt,
            configuration_snapshot: Schema.decodeSync(ConfigurationSnapshotSchema)({
              definitions: {},
              digest: "preview",
              supervisor: { providerID: "unused", id: "unused" },
              workers: {},
              sandbox: environment,
            }),
            sandbox_actor: { current: route, earlier: [] },
          }),
        );
        await Effect.runPromise(
          substrate.withClient(actor, (client) =>
            Effect.gen(function* () {
              const sessions = nativeDomain(client.session);
              yield* sessions
                .create({ id: session, ...actorLocation })
                .pipe(Effect.retry({ times: 20, schedule: Schedule.spaced("300 millis") }));
              const data = Buffer.from(previewAppSource("app-" + i)).toString("base64");
              yield* sessions.shell({
                sessionID: session,
                command:
                  "echo " +
                  data +
                  " | base64 -d > /tmp/preview-app.cjs; node /tmp/preview-app.cjs > /tmp/preview-app.log 2>&1 < /dev/null & sleep 1",
              });
            }),
          ),
        );
      }
      web.source.preview = (issue) => workers.observation.preview(Id.IssueId.make(issue));
      const previews = await Promise.all(
        routes.map((route) =>
          Effect.runPromise(workers.observation.preview(route.assignment.issue_id)),
        ),
      );
      assert.ok(
        previews.every((p) => p.state === "configured"),
        JSON.stringify(previews),
      );
      assert.equal(new Set(previews.map((p) => p.url)).size, 4);
      const page = await web.browser.newPage({ viewport: { width: 1500, height: 950 } });
      const messages: string[] = [];
      page.on("console", (message) => messages.push(message.text()));
      page.on("requestfailed", (req) => messages.push(req.url() + ": " + req.failure()?.errorText));
      await page.goto(inspectorUrl(web.origin + "/", "abra-web", "Preview"));
      const app = page
        .frameLocator('iframe[title="Application preview"]')
        .frameLocator('iframe[title="Sandbox app"]');
      try {
        await app.getByRole("heading", { name: "app-0", exact: true }).waitFor();
      } catch (error) {
        const evidence = process.env.ABRACODE_TEST_EVIDENCE_DIR;
        if (evidence) {
          await mkdir(evidence, { recursive: true });
          await writeFile(
            join(evidence, "native-preview-debug.json"),
            JSON.stringify(
              {
                previews,
                preflightFailures,
                messages,
                frames: await Promise.all(
                  page.frames().map(async (frame) => ({
                    url: frame.url(),
                    html: await frame.content().catch(() => "detached"),
                  })),
                ),
              },
              null,
              2,
            ),
          );
        }
        throw error;
      }
      await app.locator('body[data-ws="open"]').waitFor();
      assert.equal(await app.locator("body").getAttribute("data-parent"), "denied");
      assert.match(await app.locator("body").evaluate(() => document.cookie), /identity=app-0/);
      const peers = await Promise.all(
        previews.slice(1).map(async (preview, index) => {
          const peer = await page.context().newPage();
          await peer.goto(preview.url! + "/deep/path");
          await peer.getByRole("heading", { name: "app-" + (index + 1), exact: true }).waitFor();
          assert.equal(
            await peer.evaluate(() => localStorage.getItem("identity")),
            "app-" + (index + 1),
          );
          return peer;
        }),
      );
      assert.equal(
        await app.locator("body").evaluate(() => localStorage.getItem("identity")),
        "app-0",
      );
      const headers = await app
        .locator("body")
        .evaluate(async () => (await fetch("/headers")).json());
      assert.equal(headers.host, new URL(previews[0]!.url!).host);
      assert.ok(
        !Object.keys(headers).some((key) => /authorization|client-cert|^ate-/.test(key)),
        JSON.stringify(headers),
      );
      await Effect.runPromise(
        substrate.withClient(actors[0]!, (client) =>
          nativeDomain(client.session).shell({
            sessionID: routes[0]!.assignment.session_id,
            command: "printf edited > /tmp/abra-preview-version",
          }),
        ),
      );
      await app.locator("#version").getByText("edited", { exact: true }).waitFor();
      const evidence = process.env.ABRACODE_TEST_EVIDENCE_DIR;
      if (evidence) {
        await mkdir(evidence, { recursive: true });
        await page.screenshot({ path: join(evidence, "native-preview-four.png"), fullPage: true });
        await writeFile(
          join(evidence, "native-preview.snapshot.txt"),
          await page.locator("body").ariaSnapshot(),
        );
      }
      const old = previews[0]!.url!;
      let entered!: () => void;
      let release!: () => void;
      const connected = new Promise<void>((resolve) => {
        entered = resolve;
      });
      const hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      const original = substrate.previewTunnel.bind(substrate);
      let held = false;
      const race = vi
        .spyOn(Ax.prototype, "previewTunnel")
        .mockImplementation(async (actor, port, signal) => {
          const tunnel = await original(actor, port, signal);
          if (actor.name === actors[0]!.name && !held) {
            held = true;
            entered();
            await hold;
          }
          return tunnel;
        });
      t.onTestFinished(() => race.mockRestore());
      const pending = call(old);
      await connected;
      await Effect.runPromise(workers.lifecycle.stop(routes[0]!, "paused"));
      await app.locator('body[data-ws="closed"]').waitFor();
      release();
      assert.equal(await pending, 503);
      race.mockRestore();
      for (let i = 0; i < 3; i++) assert.equal(await call(old), 404);
      assert.equal((await substrate.get(actors[0]!.name)).status.state, TaskState.SUSPENDED);
      assert.equal(await call(previews[1]!.url!), 200);
      const paused = (await Effect.runPromise(
        f.records.execution(routes[0]!.assignment.issue_id),
      ))!;
      await Effect.runPromise(workers.lifecycle.resume(paused, routes[0]!.assignment.session_id));
      const resumed = await Effect.runPromise(
        workers.observation.preview(routes[0]!.assignment.issue_id),
      );
      assert.equal(resumed.state, "configured");
      assert.notEqual(resumed.url, old);
      await Effect.runPromise(workers.close);
      workers = sandboxServices(f.records);
      const restarted = await Effect.runPromise(
        workers.observation.preview(routes[0]!.assignment.issue_id),
      );
      assert.equal(restarted.state, "configured");
      assert.notEqual(restarted.url, resumed.url);
      await assert.rejects(call(resumed.url!));
      const retained = (await Effect.runPromise(
        f.records.execution(routes[0]!.assignment.issue_id),
      ))!;
      const beforeProcessRestart = await controller(retained);
      assert.equal(beforeProcessRestart.status.state, "configured");
      await beforeProcessRestart.stop();
      const afterProcessRestart = await controller(retained);
      assert.equal(afterProcessRestart.status.state, "configured");
      assert.notEqual(afterProcessRestart.status.url, beforeProcessRestart.status.url);
      await assert.rejects(call(beforeProcessRestart.status.url!));
      await afterProcessRestart.stop();
      const handingOff = await Effect.runPromise(
        workers.observation.preview(routes[2]!.assignment.issue_id),
      );
      assert.equal(handingOff.state, "configured");
      await peers[1]!.goto(handingOff.url!);
      await peers[1]!.locator('body[data-ws="open"]').waitFor();
      let handoffEntered!: () => void;
      let finishHandoff!: () => void;
      const handoffConnected = new Promise<void>((resolve) => {
        handoffEntered = resolve;
      });
      const handoffHold = new Promise<void>((resolve) => {
        finishHandoff = resolve;
      });
      let handoffHeld = false;
      const handoffRace = vi
        .spyOn(Ax.prototype, "previewTunnel")
        .mockImplementation(async (actor, port, signal) => {
          const tunnel = await original(actor, port, signal);
          if (actor.name === actors[2]!.name && !handoffHeld) {
            handoffHeld = true;
            handoffEntered();
            await handoffHold;
          }
          return tunnel;
        });
      t.onTestFinished(() => {
        finishHandoff();
        handoffRace.mockRestore();
      });
      const pendingHandoff = call(handingOff.url!);
      await handoffConnected;
      await Effect.runPromise(workers.lifecycle.stop(routes[2]!, "completed"));
      await peers[1]!.locator('body[data-ws="closed"]').waitFor();
      finishHandoff();
      assert.equal(await pendingHandoff, 503);
      handoffRace.mockRestore();
      assert.equal(await call(handingOff.url!), 404);
      assert.equal((await substrate.get(actors[2]!.name)).status.state, TaskState.SUSPENDED);
      const unaffected = await Effect.runPromise(
        workers.observation.preview(routes[1]!.assignment.issue_id),
      );
      assert.equal(await call(unaffected.url!), 200);
      const retired = actors[0]!;
      actors[0] = await replaceNativeActor(substrate, environment, retired, identities[0]!);
      assert.equal(actors[0]!.name, retired.name);
      assert.notEqual(actors[0]!.uid, retired.uid);
      assert.equal(
        (await Effect.runPromise(workers.observation.preview(routes[0]!.assignment.issue_id)))
          .state,
        "unavailable",
      );
      assert.equal(await call(restarted.url!), 404);
      for (const peer of peers) await peer.close();
      if (evidence)
        await writeFile(
          join(evidence, "native-previews.json"),
          JSON.stringify(
            {
              actors,
              previews,
              resumed,
              restarted,
              retired,
              hotReload: "file edit delivered over real WebSocket",
              pausedOldRequests: 3,
              connectRacingPause: true,
              connectRacingHandoff: true,
              handoffWebSocketClosed: true,
              restart: {
                scope:
                  "production preview owner in disposable controller processes over retained assignment snapshots",
                before: beforeProcessRestart.status,
                after: afterProcessRestart.status,
              },
              detectedUidMismatch: true,
              headers,
              cleanup: "actors/templates and task-owned browser/listeners disposed in finally",
            },
            null,
            2,
          ),
        );
    } finally {
      const cleanup = await Promise.allSettled([
        web.close(),
        Effect.runPromise(workers.close),
        ...actors.map((actor) => substrate.retire(actor)),
      ]);
      for (const result of cleanup)
        if (result.status === "rejected") assert.fail(String(result.reason));
    }
  },
);
