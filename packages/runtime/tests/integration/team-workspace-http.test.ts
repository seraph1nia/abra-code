import { request as transport } from "undici";
import { CrewError } from "../../src/domain.ts";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Effect, Exit, Scope } from "effect";
import { test } from "vite-plus/test";
import { SessionId } from "@abracode/contracts/identities";
import { TeamSessions } from "../../src/web/team-sessions.ts";
import { TeamAccess } from "../../src/web/team-access.ts";
import { readTeamInstallation } from "../../src/web/team-installation.ts";
import { workspaceServer } from "../../src/web/server.ts";
import { WorkspaceFixture } from "../helpers/web.ts";
import { sha256 } from "../../src/digest.ts";

test("rejects aliased controller homes, native endpoints and ambiguous group configuration", (t) => {
  const root = mkdtempSync(join(tmpdir(), "abra-config-"));
  t.onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const teams = ["Payments", "Search"].map((name, i) => {
    const home = join(root, name);
    mkdirSync(join(home, ".abracode/team-web"), { recursive: true, mode: 0o700 });
    mkdirSync(join(home, ".abracode/state/opencode"), { recursive: true });
    writeFileSync(join(home, ".abracode/work.sqlite"), "");
    writeFileSync(
      join(home, ".abracode/state/opencode/service.json"),
      JSON.stringify({
        id: name,
        url: "http://127.0.0.1:" + String(1234 + i),
        pid: i + 1,
        password: "fixture",
      }),
    );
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
  const native = ".abracode/state/opencode/service.json";
  writeFileSync(join(b!.home, native), readFileSync(join(a!.home, native)));
  assert.throws(() => check(teams));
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
      return { issuer: "https://issuer.test", subject: "user", name: "User", groups };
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
