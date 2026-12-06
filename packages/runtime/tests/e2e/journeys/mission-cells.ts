import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect, Exit, Scope } from "effect";
import { NodeFileSystem } from "@effect/platform-node";
import { launchReportBrowser } from "@abracode/report-renderer/browser";
import { repo } from "../../helpers/fixture-repository.ts";
import { run } from "../../effects.ts";
import { configuration } from "../../../src/config/protocol.ts";
import { nativeObservation } from "../../helpers/native-observation.ts";
import type { Page } from "playwright-core";
import { cellStream } from "../../helpers/cell-stream.ts";
import { cellPreview } from "../../helpers/cell-preview.ts";
import { teamController } from "../../helpers/team-controller.ts";
import { dexProvider } from "../../helpers/dex-provider.ts";
import { signIn } from "../../helpers/dex-browser.ts";
import { freeLoopbackPort } from "../../helpers/team-tls.ts";
import { teamInstallation } from "../../../src/web/team-installation.ts";
import { workspaceServer } from "../../../src/web/server.ts";
import { openWorkGraph } from "../../../src/work/graph.ts";
import { SessionToken } from "../../../src/web/team-sessions.ts";
import { Schema } from "effect";
import { CrewError } from "../../../src/domain.ts";
import { AbsolutePath, IssueId } from "@abracode/contracts/identities";
import { goal } from "../../helpers/work-goal.ts";
import { idleResources, retainedBytes } from "../../operational/resources.ts";
import { eventually, delay } from "../native-timing.ts";
import type { NativeHarness } from "../native-harness.ts";

/** One qualified campaign cell and two real native-controller peers, with the shipped Dex browser flow. */
export async function missionCells(h: NativeHarness) {
  const evidence = h.evidenceDirectory!;
  const proof: Record<string, unknown> = {
    native_controllers: 3,
    qualified_campaign_cells: 1,
    real_model: "not_run",
    optional_memory: "skipped; provider unavailable",
    cleanup: false,
  };
  const retain = () =>
    writeFile(join(evidence, "three-cells.json"), JSON.stringify(proof, null, 2) + "\n", {
      mode: 0o600,
    });
  await retain();
  const root = join(h.root, "peers");
  await mkdir(root, { mode: 0o700 });
  const peers: Array<Awaited<ReturnType<typeof teamController>>> = [];
  const scope = Scope.makeUnsafe();
  let browser: Awaited<ReturnType<typeof launchReportBrowser>> | undefined;
  let dex: Awaited<ReturnType<typeof dexProvider>> | undefined;
  let preview: Awaited<ReturnType<typeof cellPreview>> | undefined;
  const streams: Array<Awaited<ReturnType<typeof cellStream>>> = [];
  let failure: unknown;
  const cleanupErrors: unknown[] = [];
  try {
    for (const name of ["search", "docs"]) peers.push(await teamController(root, name));
    const cold = performance.now();
    const ids = await Promise.all(
      peers.map(async (peer, n) => {
        const repository = await run(repo(peer.home, "repository"));
        await peer.configure(
          `mission_pilot: true\nrepositories:\n  - {id: api, path: ${repository}, verification: [["node", "--version"]]}\n`,
        );
        const issue = await Effect.runPromise(
          Effect.scoped(
            Effect.gen(function* () {
              const graph = yield* openWorkGraph({
                work_database: AbsolutePath.make(join(peer.home, ".abracode/work.sqlite")),
              });
              return yield* graph.create({
                ...goal(`private-cell-${n}`),
                title: `private-cell-${n}-sentinel`,
              });
            }),
          ).pipe(Effect.provide(NodeFileSystem.layer)),
        );
        await peer.cli("serve");
        const native = await peer.connect();
        const report = await Effect.runPromise(
          native.client.rpc(configuration).reconcile(
            {
              session_id: native.supervisor.id,
              action: "apply",
              config_path: AbsolutePath.make(peer.selected),
            },
            { location: native.location },
          ),
        );
        assert.ok(
          report.outcomes.every((outcome) =>
            ["registered/ready", "registered/setup-blocked"].includes(outcome.status),
          ),
          JSON.stringify(report.outcomes),
        );
        return issue.id;
      }),
    );
    proof.peer_cold_start_ms = performance.now() - cold;
    await retain();
    const port = await freeLoopbackPort(),
      origin = `http://web.abra.localhost:${port}`;
    dex = await dexProvider(h.t, root, origin);
    proof.dex_project = dex.project;
    const manifest = join(root, "cells.json");
    const homes = [h.home, ...peers.map((p) => p.home)],
      names = ["Payments", "Search", "Docs"];
    await writeFile(
      manifest,
      JSON.stringify({
        issuer: dex.issuer,
        clientId: "abra-web",
        teams: homes.map((home, n) => ({ name: names[n], group: names[n], home })),
      }),
    );
    proof.mapping = homes.map((home, n) => ({
      home,
      group: names[n],
      account: ["alice", "carol", "dana"][n],
    }));
    const teams = await Effect.runPromise(
      teamInstallation(manifest, "local-abra-demo-client", port).pipe(
        Effect.provide(NodeFileSystem.layer),
        Effect.provideService(Scope.Scope, scope),
      ),
    );
    await Effect.runPromise(
      workspaceServer({ port, teams }).pipe(Effect.provideService(Scope.Scope, scope)),
    );
    browser = await launchReportBrowser();
    const pages = await Promise.all(
      ["alice", "carol", "dana"].map(async (account, n) => {
        const page = await (await browser!.newContext({ ignoreHTTPSErrors: true })).newPage();
        await signIn(page, origin, account);
        await page
          .getByText(["Alice · Payments", "Carol · Search", "Dana · Docs"][n]!, { exact: true })
          .waitFor();
        return page;
      }),
    );
    const bob = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
    await signIn(bob, origin, "bob");
    await bob.getByText("Bob · Payments", { exact: true }).waitFor();
    const sentinels = (await Promise.all([...pages, bob].map((page) => page.context().cookies())))
      .flat()
      .filter((cookie) => cookie.name === "__Host-abra-session")
      .map((cookie) => cookie.value);
    const issued = await Promise.all(
      [h.home, ...peers.map((peer) => peer.home)].map(
        async (home) =>
          JSON.parse(await readFile(join(home, ".abracode/state/opencode/service.json"), "utf8"))
            .password as string,
      ),
    );
    const [alice, carol, dana] = pages;
    assert.ok(alice && carol && dana);
    const campaign = JSON.parse(await readFile(join(evidence, "mission-campaign.json"), "utf8"));
    const expand = campaign.campaign.members.find((m: any) => m.key === "api-expand").issue_id;
    const pendingTask = campaign.input.tasks[0];
    const { client_key: _key, dependencies: _dependencies, ...work } = pendingTask;
    const pending = (
      await h.invoke("abra_work_create", {
        ...work,
        dependencies: [],
        request_id: "cell-private-pending-scope",
      })
    ).issue.id;
    await h.invoke("abra_work_start", { issue_id: pending });
    const approval = await h.invoke("abra_work_approve", { issue_id: pending, kind: "plan" });
    const snapshot = await Effect.runPromise(teams.teams[0]!.backend.snapshot);
    const form = snapshot.forms.find((f) => f.form.id === approval.form_id)!;
    assert.ok(form?.active && form.binding);
    preview = await cellPreview(teams.teams[0]!.sessions, async () => {
      await Effect.runPromise(
        teams.teams[0]!.backend.work.overview({ issue_id: IssueId.make(expand) }),
      );
    });
    const previewURL = preview.url;
    teams.teams[0]!.backend.preview = (issue) =>
      issue === expand
        ? Effect.succeed({
            state: "configured" as const,
            message: "Owned guest transport fixture",
            url: previewURL,
          })
        : Effect.fail(new CrewError("ISSUE_MISSING", "Unknown preview fixture issue"));
    const viewer = await alice.context().newPage();
    await viewer.goto(origin + "/api/preview/frame?issue_id=" + expand);
    const viewerStatus = viewer.frameLocator("iframe").locator("output");
    await viewerStatus.getByText("Connected", { exact: true }).waitFor();
    const overview = await (
      await alice.request.get(origin + "/api/work/overview?issue_id=" + expand)
    ).json();
    assert.ok(overview.mission);
    const missionURL =
      "/api/work/mission?" +
      new URLSearchParams({
        campaign_id: overview.mission.id,
        controller_id: overview.mission.controller_id,
      });
    const ownMission = (page: Page) =>
      nativeObservation(async () => {
        const response = await page.request.get(origin + missionURL);
        const value = await response.json();
        if (
          response.status() === 503 &&
          ["OBSERVATION_CHANGED", "OBSERVATION_UNAVAILABLE"].includes(value.code)
        )
          throw new CrewError(value.code, "Retained observation changed");
        assert.equal(response.status(), 200, "Owned mission read: " + value.code);
        return value;
      });
    const current = await ownMission(alice);
    const ownStream = await cellStream(alice, origin, teams, h.supervisor.id);
    streams.push(ownStream);
    await eventually(async () => ownStream.text.includes("MESSAGES_SNAPSHOT") || undefined);
    assert.doesNotMatch(ownStream.text, /private-cell-0-sentinel|private-cell-1-sentinel/);
    for (const page of [carol, dana]) {
      const account = await (await page.request.get(origin + "/auth/session")).json();
      const foreign = await page.request.post(origin + "/api/copilotkit/agent/abra/connect", {
        headers: { origin, "x-abra-document": account.tag },
        data: {
          threadId: h.supervisor.id,
          runId: "foreign-observe",
          messages: [],
          tools: [],
          context: [],
          state: {},
        },
      });
      assert.equal(foreign.status(), 403);
    }
    const foreign = [
      "/api/work/overview?issue_id=" + expand,
      missionURL,
      missionURL + "&operation_id=" + campaign.checkpoints[0].operation_id,
      "/api/work/artifacts?issue_id=" + expand,
      "/api/work/diff?issue_id=" + expand,
      "/api/work/worker-history?issue_id=" +
        expand +
        "&session_id=" +
        campaign.statuses["api-expand"].apply_session_id,
      "/api/preview/frame?issue_id=" + expand,
    ];
    const foreignReads: Array<{ path: string; status: number }> = [];
    for (const page of [carol, dana]) {
      const search = await page.request.get(origin + "/api/work/find?state=all&search=Deliver");
      assert.deepEqual((await search.json()).entries, []);
      for (const path of foreign) {
        const response = await page.request.get(origin + path);
        foreignReads.push({ path, status: response.status() });
        assert.ok(!(await response.text()).includes(campaign.input.goal));
      }
    }
    proof.foreign_read_results = foreignReads;
    await retain();
    assert.ok(
      foreignReads.every((read) => read.status >= 400),
      JSON.stringify(foreignReads),
    );
    for (const page of [carol, dana]) {
      const account = await (await page.request.get(origin + "/auth/session")).json();
      const refused = await page.request.post(origin + "/api/form/reply", {
        headers: { origin, "x-abra-document": account.tag },
        data: { id: form.form.id, binding: form.binding, answer: { authorize: true } },
      });
      assert.ok(refused.status() >= 400);
    }
    assert.notEqual(
      (await h.client.session.form.get({ sessionID: h.supervisor.id, formID: form.form.id })).state
        .status,
      "answered",
    );
    const cookies = await alice.context().cookies();
    const token = cookies.find((c) => c.name === "__Host-abra-session")!;
    for (const team of teams.teams.slice(1))
      assert.equal(team.sessions.lookup(Schema.decodeSync(SessionToken)(token.value)), undefined);
    proof.foreign_reads = {
      attempts: foreign.length * 2,
      refused: true,
      search_empty: true,
      copied_session_refused: true,
    };
    proof.controller_ids = current.controller_id;
    await retain();
    const peerGet = (n: number) =>
      pages[n + 1]!.request.get(origin + "/api/work/overview?issue_id=" + ids[n]);
    assert.equal((await peerGet(0)).status(), 200);
    assert.equal((await peerGet(1)).status(), 200);
    await peers[0]!.stop();
    await eventually(async () => (await peerGet(0)).status() >= 400 || undefined);
    assert.equal((await peerGet(1)).status(), 200);
    assert.equal((await ownMission(alice)).id, current.id);
    await peers[0]!.cli("serve");
    await eventually(async () => (await peerGet(0)).status() === 200 || undefined);
    // Same native controller/session/store after restart; returning aliases are covered by the effective-identity integration regression.
    assert.equal((await (await peerGet(0)).json()).work.issue_id, ids[0]);
    proof.outage = {
      failed_cell: "Search",
      peer_payments: "usable",
      peer_docs: "usable",
      restored_original_issue: ids[0],
    };
    await retain();
    assert.equal(
      ownStream.closed,
      false,
      "Native observation stays live before account revocation",
    );
    await alice
      .getByRole("textbox", { name: "Message Abra" })
      .fill("payments-private-draft-sentinel");
    await signIn(alice, origin, "carol", { switchAccount: true });
    await alice.getByText("Carol · Search", { exact: true }).waitFor();
    await viewerStatus.getByText("Closed", { exact: true }).waitFor();
    await eventually(async () => ownStream.closed || undefined, 8000);
    assert.equal((await ownMission(bob)).id, current.id);
    assert.equal((await viewer.goto(previewURL))?.status(), 403);
    assert.equal(await alice.getByRole("textbox", { name: "Message Abra" }).inputValue(), "");
    assert.doesNotMatch(
      await alice.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
      /payments-private-draft-sentinel/,
    );
    assert.ok((await alice.request.get(origin + missionURL)).status() >= 400);
    await dana.getByRole("button", { name: "Sign out" }).click();
    await dana.getByRole("link", { name: "Sign in with Dex" }).waitFor();
    assert.equal(
      (await carol.request.get(origin + "/api/work/overview?issue_id=" + ids[0])).status(),
      200,
    );
    const carolCookie = (await carol.context().cookies()).find(
      (c) => c.name === "__Host-abra-session",
    )!;
    const carolSession = teams.session("__Host-abra-session=" + carolCookie.value)!;
    teams.teams[1]!.sessions.db.prepare("UPDATE sessions SET expires=? WHERE digest=?").run(
      Date.now() + 1500,
      carolSession.digest,
    );
    const expiring = await cellStream(carol, origin, teams, teams.teams[1]!.backend.sessionID);
    streams.push(expiring);
    await eventually(async () => expiring.closed || undefined, 8000);
    assert.equal((await ownMission(bob)).id, current.id);
    await carol.reload();
    await carol.getByRole("link", { name: "Sign in with Dex" }).waitFor();
    proof.browser = {
      real_dex_accounts: 4,
      account_switch_clears_draft: true,
      logout_peer_preserved: true,
      expiry_refused: true,
      human_participants: 0,
    };
    proof.resource_measurement_context =
      "One-second native-service samples after browser interactions, with a pending scope decision and observers connected; excludes AX/browser process cost";
    const resources = [];
    for (const home of homes) {
      const service = JSON.parse(
        await readFile(join(home, ".abracode/state/opencode/service.json"), "utf8"),
      );
      const measuredRoots = [
        join(home, ".abracode"),
        home === h.home ? join(h.root, "data") : join(home, "account/data"),
      ];
      resources.push({
        home,
        measured_roots: measuredRoots,
        pid: service.pid,
        idle: await idleResources(service.pid, async () => {
          await delay(1000);
        }),
        retained: {
          ...(await retainedBytes(measuredRoots)),
          coverage:
            "Controller .abracode and native XDG data roots; excludes source repositories, dependency caches, AX platform and browser state",
        },
      });
    }
    proof.resources = resources;
    const logs = await dex.logs();
    const visible = await Promise.all(
      pages.map((page) =>
        page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie])),
      ),
    );
    assert.ok(![...visible, logs.stdout, logs.stderr].join("\n").includes(token.value));
    assert.ok(preview.headers.length >= 2);
    const exposed = [
      ...visible,
      logs.stdout,
      logs.stderr,
      JSON.stringify(preview.headers),
      ownStream.text,
      JSON.stringify(current),
    ].join("\n");
    assert.ok([...sentinels, ...issued].every((secret) => secret && !exposed.includes(secret)));
    assert.ok(!JSON.stringify(preview.headers).includes(token.value));
    proof.observation_streams = {
      source: "Actual native AG-UI connections",
      own_thread_observed: true,
      foreign_threads_refused: 2,
      switched_account_stream_closed: ownStream.closed,
      expired_stream_closed: expiring.closed,
      coworker_still_usable: true,
    };
    proof.preview = {
      source:
        "Owned guest HTTP/WebSocket fixture behind production session gateway; no AX browser workload claim",
      connected: true,
      revoked_after_account_switch: true,
      foreign_frame_refused: true,
    };
    proof.foreign_forms = { copied_exact_binding: "refused", original_still_unanswered: true };
    proof.credential_sentinels =
      "All four Dex session values and three native issued service credentials absent from browser-readable storage, native observation payloads, preview headers and Dex logs";
  } catch (error) {
    failure = error;
    proof.failure = error instanceof Error ? error.message.slice(0, 2048) : "Cell journey failed";
  } finally {
    const close = async (action: () => void | Promise<void>) => {
      try {
        await action();
      } catch (error) {
        cleanupErrors.push(error);
      }
    };
    for (const stream of streams) await close(() => stream.close());
    await close(async () => {
      await browser?.close();
    });
    await close(async () => {
      await preview?.close();
    });
    await close(() => Effect.runPromise(Scope.close(scope, Exit.void)));
    for (const peer of peers) await close(() => peer.stop());
    await close(async () => {
      await dex?.close();
    });
    proof.cleanup = cleanupErrors.length === 0;
    proof.cleanup_errors = cleanupErrors.map((error) =>
      error instanceof Error ? error.message.slice(0, 2048) : "Cleanup failed",
    );
    await retain();
  }
  if (failure) throw failure;
  if (cleanupErrors.length)
    throw new AggregateError(cleanupErrors, "Cell resource cleanup is unconfirmed");
}
