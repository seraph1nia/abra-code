import { request as transport } from "undici";
import { CrewError } from "../../src/domain.ts";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Effect, Exit, Scope } from "effect";
import { test } from "vite-plus/test";
import { AbsolutePath, SessionId } from "@abracode/contracts/identities";
import { TeamSessions } from "../../src/web/team-sessions.ts";
import { TeamAccess } from "../../src/web/team-access.ts";
import {
  controllerResourcesConflict,
  readTeamInstallation,
} from "../../src/web/team-installation.ts";
import { workspaceServer } from "../../src/web/server.ts";
import { WorkspaceFixture } from "../helpers/web.ts";
import { sha256 } from "../../src/digest.ts";

test("every native cell pair rejects shared installation identity and overlapping state", () => {
  const cells = Array.from({ length: 10 }, (_, n) => ({
    home: AbsolutePath.make(`/private/cell-${n}`),
    session_id: SessionId.make(`ses_cell_${n}`),
    session_directory: AbsolutePath.make(`/private/cell-${n}/sessions`),
    work_database: AbsolutePath.make(`/private/cell-${n}/work.sqlite`),
    repository_root: AbsolutePath.make(`/private/cell-${n}/repositories`),
    memory_reservation: AbsolutePath.make(`/private/cell-${n}.memory`),
    coding_installations: [
      {
        installation_uid: `installation-${n}`,
        atespace: "default",
        state_directory: AbsolutePath.make(`/native/cell-${n}`),
      },
    ],
  }));
  for (let size = 2; size <= 10; size++)
    for (let a = 0; a < size; a++)
      for (let b = a + 1; b < size; b++) {
        const left = cells[a]!,
          right = cells[b]!;
        const conflict = (other: typeof right) =>
          controllerResourcesConflict(
            left,
            other,
            `http://127.0.0.1:${4100 + a}`,
            `http://127.0.0.1:${4100 + b}`,
          );
        assert.equal(conflict(right), false);
        assert.equal(
          conflict({
            ...right,
            coding_installations: [
              {
                ...right.coding_installations[0]!,
                installation_uid: left.coding_installations[0]!.installation_uid,
                atespace: "different",
              },
            ],
          }),
          true,
        );
        for (const path of [
          left.coding_installations[0]!.state_directory,
          left.coding_installations[0]!.state_directory + "/child",
          left.home + "/native",
          left.memory_reservation + "/native",
        ])
          assert.equal(
            conflict({
              ...right,
              coding_installations: [
                { ...right.coding_installations[0]!, state_directory: AbsolutePath.make(path) },
              ],
            }),
            true,
          );
        assert.equal(
          conflict({ ...right, memory_reservation: left.coding_installations[0]!.state_directory }),
          true,
        );
      }
});

test("rejects aliased controller homes and ambiguous group configuration", (t) => {
  const root = mkdtempSync(join(tmpdir(), "abra-config-"));
  t.onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const teams = ["Payments", "Search"].map((name) => {
    const home = join(root, name);
    mkdirSync(home);
    return { name, group: name, home };
  });
  const path = join(root, "config.json");
  const check = (items: typeof teams) => {
    writeFileSync(
      path,
      JSON.stringify({ issuer: "https://issuer.test", clientId: "abra", teams: items }),
    );
    return readTeamInstallation(path);
  };
  assert.equal(check(teams).teams.length, 2);
  const [a, b] = teams;
  assert.throws(() => check([a!, { ...b!, group: a!.group }]));
  symlinkSync(a!.home, join(root, "alias"));
  assert.throws(() => check([a!, { ...b!, home: join(root, "alias") }]));
  const cells = Array.from({ length: 10 }, (_, i) => ({
    name: "Cell" + i,
    group: "Group" + i,
    home: join(root, "cell-" + i),
  }));
  for (const cell of cells) mkdirSync(cell.home);
  assert.throws(() => check(cells.slice(0, 1)));
  assert.throws(() => check([...cells, { name: "Overflow", group: "Overflow", home: a!.home }]));
  for (let size = 2; size <= 10; size++) {
    const admitted = cells.slice(0, size);
    assert.equal(check(admitted).teams.length, size);
    // Every pair is exercised, including collisions exclusively in later entries.
    for (let i = 0; i < size; i++)
      for (let j = i + 1; j < size; j++)
        for (const field of ["name", "group", "home"] as const) {
          const bad = admitted.map((cell, index) =>
            index === j ? { ...cell, [field]: admitted[i]![field] } : cell,
          );
          assert.throws(() => check(bad));
        }
  }
  symlinkSync(cells[0]!.home, join(root, "cell-alias"));
  assert.throws(() =>
    check([cells[0]!, cells[1]!, { ...cells[2]!, home: join(root, "cell-alias") }]),
  );
  mkdirSync(cells[1]!.home + ".memory");
  assert.throws(() =>
    check([cells[0]!, cells[1]!, { ...cells[2]!, home: cells[1]!.home + ".memory" }]),
  );
});

test("global guard admits only the callback navigation, selects one team's routes and drains the signed-out observer", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "abra-http-"));
  const scope = await Effect.runPromise(Scope.make());
  const teams = ["Payments", "Search"].map((name) => {
    const dir = join(root, name);
    mkdirSync(dir);
    const backend = new WorkspaceFixture();
    Object.assign(backend, { sessionID: SessionId.make("ses_" + name) });
    Object.assign(backend, {
      history: () =>
        Effect.succeed({
          messages: [
            { id: "shared-id", role: "user", text: name + " conversation", at: backend.value.at },
          ],
        }),
    });
    backend.value = {
      ...backend.value,
      session_id: backend.sessionID,
      projects: [{ id: name, name, path: "/" + name }],
    };
    return { name, group: name, backend, sessions: new TeamSessions(dir) };
  });
  t.onTestFinished(async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void));
    for (const team of teams) team.sessions.close();
    rmSync(root, { recursive: true, force: true });
  });
  let calls = 0;
  let groups = ["Payments"];
  const access = new TeamAccess(teams, {
    start: async () => ({ browser: "bound", url: "https://issuer.test" }),
    finish: async (browser) => {
      calls++;
      assert.equal(browser, "bound");
      return {
        issuer: "https://issuer.test",
        subject: "user-" + calls,
        name: "User " + calls,
        groups,
      };
    },
  });
  const { origin } = await Effect.runPromise(
    workspaceServer({ port: 0, teams: access }).pipe(Effect.provideService(Scope.Scope, scope)),
  );
  const request = (path: string, headers: Record<string, string> = {}, init: RequestInit = {}) =>
    fetch(origin + path, { ...init, headers, redirect: "manual" });
  // Fetch sets Sec-Fetch-Mode itself. Send actual navigation metadata on the wire.
  const navigation = async (
    path: string,
    headers: Record<string, string>,
    method: "GET" | "POST" = "GET",
  ) => {
    const raw = await transport(origin + path, { headers, method });
    const resultHeaders = new Headers();
    for (const [name, value] of Object.entries(raw.headers)) {
      if (value !== undefined)
        for (const entry of Array.isArray(value) ? value : [value])
          resultHeaders.append(name, entry);
    }
    return new Response(await raw.body.text(), { status: raw.statusCode, headers: resultHeaders });
  };
  const callback = "/auth/callback?code=unused";
  const nav = {
    "sec-fetch-mode": "navigate",
    "sec-fetch-dest": "document",
    "sec-fetch-site": "cross-site",
    cookie: "__Host-abra-login=bound",
  };
  for (const [path, headers, method] of [
    [callback, { ...nav, host: "other.localhost" }, "GET"],
    [callback, { ...nav, "sec-fetch-mode": "cors" }, "GET"],
    [callback, { ...nav, "sec-fetch-dest": "iframe" }, "GET"],
    [callback, nav, "POST"],
    [callback, { ...nav, cookie: "" }, "GET"],
    ["/auth/callback/extra", nav, "GET"],
    ["/api/bootstrap", nav, "GET"],
  ] as const)
    assert.equal((await navigation(path, headers, method)).status, 403);
  assert.equal(calls, 0);
  for (const denied of [[], ["Unknown"], ["Payments", "Search"]]) {
    groups = denied;
    assert.equal((await navigation(callback, nav)).status, 403);
  }
  groups = ["Payments"];
  const login = async (site: string) => {
    const r = await navigation(callback, { ...nav, "sec-fetch-site": site });
    assert.equal(r.status, 200);
    const header = r.headers.getSetCookie().find((s) => s.startsWith("__Host-abra-session="))!;
    assert.match(header, /HttpOnly/i);
    assert.match(header, /SameSite=Lax/i);
    assert.match(header, /Secure/i);
    assert.doesNotMatch(header, /Domain=/i);
    const cookie = header.split(";")[0]!;
    const status = await (await request("/auth/session", { cookie })).json();
    assert.equal(status.team, groups[0]);
    return { cookie, tag: String(status.tag) };
  };
  const alice = await login("cross-site"),
    bob = await login("same-site");
  groups = ["Search"];
  const carol = await login("cross-site");
  const api = "/api/settings/repositories";
  assert.equal((await request(api)).status, 401);
  assert.match(await (await request(api, { cookie: bob.cookie })).text(), /Payments/);
  assert.doesNotMatch(await (await request(api, { cookie: carol.cookie })).text(), /Payments/);
  for (const [user, team] of [
    [alice, "Payments"],
    [bob, "Payments"],
    [carol, "Search"],
  ] as const) {
    const history = await request("/api/history?cursor=shared-id", { cookie: user.cookie });
    assert.equal(history.status, 200);
    assert.deepEqual(
      (await history.json()).messages.map((m: { text: string }) => m.text),
      [team + " conversation"],
    );
  }
  assert.equal(
    (await request(api, { cookie: carol.cookie, "x-abra-document": alice.tag })).status,
    401,
  );
  const post = (
    path: string,
    user: typeof alice,
    body: unknown,
    extra: Record<string, string> = {},
  ) =>
    request(
      path,
      {
        cookie: user.cookie,
        "x-abra-document": user.tag,
        origin,
        "content-type": "application/json",
        ...extra,
      },
      { method: "POST", body: JSON.stringify(body) },
    );
  for (const member of [alice, bob]) {
    const response = await post("/api/presence", member, {
      action: "away",
      expected_revision: 0,
      request_id: "away",
    });
    assert.equal(response.status, 403);
  }
  teams[0]!.backend.work.report = () => Effect.succeed({ content: "Payments approval evidence" });
  teams[1]!.backend.work.report = () =>
    Effect.fail(new CrewError("ISSUE_MISSING", "Unknown issue"));
  Object.assign(teams[1]!.backend, {
    replyForm: () => Effect.fail(new CrewError("NOT_FOUND", "Unknown approval")),
  });
  const approval = { id: "frm_payments", binding: "payments-binding", answer: { authorize: true } };
  assert.equal((await post("/api/form/reply", bob, approval)).status, 200);
  assert.equal((await post("/api/form/reply", carol, approval)).status, 404);
  assert.equal(teams[0]!.backend.replies, 1);
  const report = "/api/work/report?issue_id=abra-web";
  assert.match(
    await (await request(report, { cookie: bob.cookie })).text(),
    /Payments approval evidence/,
  );
  assert.equal((await request(report, { cookie: carol.cookie })).status, 404);
  const thread = teams[0]!.backend.sessionID;
  const observeBody = {
    threadId: thread,
    runId: "observe",
    messages: [],
    context: [],
    tools: [],
    forwardedProps: {},
  };
  const connect = "/api/copilotkit/agent/abra/connect";
  assert.equal((await post(connect, carol, observeBody)).status, 403);
  for (const path of ["/auth/logout", "/api/abra/submit"])
    assert.equal((await post(path, alice, {}, { origin: "https://other.test" })).status, 403);
  assert.equal(
    (await post("/auth/logout", carol, {}, { "x-abra-document": alice.tag })).status,
    401,
  );
  const stream = await post(connect, alice, observeBody, { accept: "text/event-stream" });
  assert.equal(stream.status, 200);
  const reader = stream.body!.getReader();
  assert.equal((await reader.read()).done, false);
  assert.equal((await post("/auth/logout", alice, {})).status, 303);
  const drain = async () => {
    while (!(await reader.read()).done) {
      /* drain already buffered frames */
    }
  };
  await drain().catch(() => {});
  assert.equal((await request(api, { cookie: alice.cookie })).status, 401);
  assert.equal((await request(api, { cookie: bob.cookie })).status, 200);
  const token = bob.cookie.split("=")[1]!;
  assert.ok(!readFileSync(join(root, "Payments", "sessions.sqlite")).includes(token));
  teams[0]!.sessions.db
    .prepare("UPDATE sessions SET expires=? WHERE digest=?")
    .run(Date.now() + 300, sha256(token));
  const expiring = await post(connect, bob, observeBody, { accept: "text/event-stream" });
  assert.equal(expiring.status, 200);
  await expiring.text().catch(() => {});
  assert.equal((await request(api, { cookie: bob.cookie })).status, 401);
  assert.equal((await request(api, { cookie: carol.cookie })).status, 200);
});
