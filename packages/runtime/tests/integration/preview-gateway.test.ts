import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { TeamSessions } from "../../src/web/team-sessions.ts";
import { sha256 } from "../../src/digest.ts";
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { connect, type Socket } from "node:net";
import { once } from "node:events";
import { test } from "vite-plus/test";
import { PreviewGateway, type PreviewTarget } from "../../src/sandbox/preview-gateway.ts";

async function fixture(
  t: { onTestFinished(fn: () => Promise<void>): void },
  sessions?: TeamSessions,
) {
  const gateway = new PreviewGateway(sessions);
  t.onTestFinished(() => gateway.close());
  const upstreams = new Set<Socket>();
  const upgrades: import("node:http").IncomingHttpHeaders[] = [];
  const forbiddenCookies = [
    "__Host-abra-preview=fake; Path=/; Secure",
    "abra-session=fake; Path=/",
    "wide=fake; Domain=abra.localhost",
  ];
  const server = createServer((req, res) => {
    if (req.url === "/stream") {
      res.write("first\n");
      setTimeout(() => res.end("last\n"), 100);
      return;
    }
    if (req.url === "/stall") {
      res.write("waiting");
      return;
    }
    if (req.url === "/redirect") {
      res.writeHead(302, {
        location: "/deep/path",
        "set-cookie": ["app=one; Path=/; SameSite=Lax", ...(sessions ? forbiddenCookies : [])],
      });
      res.end();
      return;
    }
    let body = "";
    req.on("data", (data) => {
      body += data;
    });
    req.on("end", () =>
      res.end(JSON.stringify({ url: req.url, method: req.method, headers: req.headers, body })),
    );
  });
  server.on("connection", (socket) => {
    upstreams.add(socket);
    socket.on("close", () => upstreams.delete(socket));
  });
  server.on("upgrade", (req, socket) => {
    if (req.url === "/decline") {
      socket.end(
        "HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nSet-Cookie: abra-reserved=private\r\n\r\n",
      );
      return;
    }
    upgrades.push(req.headers);
    const cookies = sessions
      ? ["app=two; Path=/", ...forbiddenCookies].map((c) => "Set-Cookie: " + c + "\r\n").join("")
      : "";
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
        cookies +
        "\r\nhello",
    );
    socket.on("data", (data) => socket.write(data));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  t.onTestFinished(async () => {
    for (const socket of upstreams) socket.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const target = (key: string): PreviewTarget => ({
    key,
    validate: async () => {},
    connect: async (signal) => {
      const socket = connect({ host: "127.0.0.1", port: address.port, signal });
      await once(socket, "connect");
      return { socket, close: () => socket.destroy() };
    },
  });
  function call(
    url: string,
    path = "/",
    options: { method?: string; headers?: Record<string, string>; body?: string } = {},
  ) {
    return new Promise<{
      status: number;
      body: string;
      headers: import("node:http").IncomingHttpHeaders;
    }>((resolve, reject) => {
      const origin = new URL(url);
      const req = request(
        {
          hostname: "127.0.0.1",
          port: origin.port,
          path,
          method: options.method ?? "GET",
          headers: { host: origin.host, ...options.headers },
        },
        (res) => {
          let body = "";
          res.on("data", (data) => {
            body += data;
          });
          res.on("error", reject);
          res.on("end", () => resolve({ status: res.statusCode!, body, headers: res.headers }));
        },
      );
      req.on("error", reject);
      req.end(options.body);
    });
  }
  return { gateway, target, call, upgrades };
}

async function upgrade(target: string, headers: Record<string, string>, path = "/hmr") {
  const url = new URL(target);
  const socket = connect(Number(url.port), "127.0.0.1");
  try {
    await once(socket, "connect", { signal: AbortSignal.timeout(3000) });
    const lines = Object.entries(headers)
      .map(([name, value]) => `${name}: ${value}\r\n`)
      .join("");
    socket.write(
      `GET ${path} HTTP/1.1\r\nHost: ${url.host}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nOrigin: ${url.origin}\r\n${lines}\r\n`,
    );
    const signal = AbortSignal.timeout(3000);
    let response = "";
    while (!response.includes("\r\n\r\n"))
      response += String((await once(socket, "data", { signal }))[0]);
    return response;
  } finally {
    socket.destroy();
  }
}

test("preview origins forward root paths, arbitrary app methods and streaming without routing headers", async (t) => {
  const f = await fixture(t);
  const addresses = await Promise.all(
    ["one", "two", "three", "four"].map((key) => f.gateway.address(f.target(key))),
  );
  assert.equal(new Set(addresses.map((url) => new URL(url).hostname)).size, 4);
  const url = addresses[0]!;
  const response = await f.call(url, "/deep/path?asset=/main.js", {
    method: "PATCH",
    body: "x".repeat(300000),
    headers: {
      origin: url,
      "ate-target-actor": "other",
      "x-forwarded-client-cert": "secret",
      authorization: "Bearer app-token",
    },
  });
  assert.equal(response.status, 200);
  const app = JSON.parse(response.body);
  assert.equal(app.method, "PATCH");
  assert.equal(app.url, "/deep/path?asset=/main.js");
  assert.equal(app.body.length, 300000);
  assert.equal(app.headers.host, new URL(url).host);
  assert.equal(app.headers.origin, url);
  assert.equal(app.headers.authorization, "Bearer app-token");
  assert.equal(app.headers["ate-target-actor"], undefined);
  assert.equal(app.headers["x-forwarded-client-cert"], undefined);
  const redirect = await f.call(url, "/redirect");
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.location, "/deep/path");
  assert.deepEqual(redirect.headers["set-cookie"], ["app=one; Path=/; SameSite=Lax"]);
  assert.equal((await f.call(url, "/stream")).body, "first\nlast\n");
  const unknown = new URL(url);
  unknown.hostname = "unknown.localhost";
  assert.equal((await f.call(unknown.href)).status, 404);
  assert.equal((await f.call(url, "http://elsewhere/")).status, 400);
});

test("revocation aborts pending CONNECT, closes streams/upgrades and leaves peers usable", async (t) => {
  const f = await fixture(t);
  let release!: () => void;
  let entered!: () => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  let sent = false;
  const target = f.target("racing");
  target.connect = async (signal) => {
    entered();
    await pending;
    signal.throwIfAborted();
    sent = true;
    throw new Error("must not send");
  };
  const url = await f.gateway.address(target);
  const racing = f.call(url);
  await started;
  f.gateway.revoke("racing");
  release();
  assert.equal((await racing).status, 503);
  assert.equal(sent, false);
  for (let i = 0; i < 3; i++) assert.equal((await f.call(url)).status, 404);
  const fresh = await f.gateway.address(f.target("racing"));
  assert.notEqual(fresh, url);
  assert.equal((await f.call(fresh)).status, 200);
  const peer = await f.gateway.address(f.target("peer"));
  const parsed = new URL(fresh);
  const socket = connect(Number(parsed.port), "127.0.0.1");
  await once(socket, "connect");
  const upgraded = once(socket, "data");
  socket.write(
    `GET /hmr HTTP/1.1\r\nHost: ${parsed.host}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`,
  );
  assert.match(String((await upgraded)[0]), /^HTTP\/1.1 101/);
  const closed = once(socket, "close");
  f.gateway.revoke("racing");
  await closed;
  assert.equal((await f.call(peer)).status, 200);
  const stall = new URL(peer);
  const stalled = request({
    host: "127.0.0.1",
    port: stall.port,
    path: "/stall",
    headers: { host: stall.host },
  });
  stalled.end();
  const [response] = await once(stalled, "response");
  response.resume();
  const ended = new Promise<void>((resolve) => response.once("close", resolve));
  response.on("error", () => {});
  f.gateway.revoke("peer");
  await ended;
});

test("detected generation or actor drift fails closed and old addresses cannot retarget", async (t) => {
  const f = await fixture(t);
  let valid = true;
  const target = f.target("owned");
  target.validate = async () => {
    if (!valid) throw new Error("assignment changed");
  };
  const url = await f.gateway.address(target);
  assert.equal((await f.call(url)).status, 200);
  valid = false;
  assert.equal((await f.call(url)).status, 503);
  valid = true;
  assert.equal((await f.call(url)).status, 404);
  assert.notEqual(await f.gateway.address(target), url);
});

test("team preview listener requires a one-use handoff for its host and checks the session on HTTP and WebSocket admission", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "abra-preview-"));
  const sessions = new TeamSessions(dir);
  t.onTestFinished(() => {
    sessions.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const f = await fixture(t, sessions);
  const target = await f.gateway.address(f.target("writer"));
  const host = new URL(target).host;
  const origin = "http://web.abra.localhost:4097";
  const cookie = sessions.issue({
    issuer: "fixture",
    subject: "alice",
    name: "Alice",
    groups: ["Payments"],
  });
  const session = sessions.lookup(cookie)!;
  const ticket = sessions.ticket(session.digest, host, origin);
  const redeem = (value: string, source: string) =>
    f.call(target, "/.abra/login", {
      method: "POST",
      headers: {
        origin: source,
        "content-type": "application/x-www-form-urlencoded",
        "content-length": "50",
      },
      body: "ticket=" + value,
    });
  assert.equal((await f.call(target)).status, 403);
  const unauthorizedUpgrade = await f.call(target, "/hmr", {
    headers: { connection: "Upgrade", upgrade: "websocket", origin: target },
  });
  assert.equal(unauthorizedUpgrade.status, 403);
  assert.equal((await redeem(ticket, "http://web.abra.localhost:9999")).status, 403);
  const expired = sessions.ticket(session.digest, host, origin);
  sessions.db.prepare("UPDATE preview_grants SET expires=0 WHERE digest=?").run(sha256(expired));
  assert.equal((await redeem(expired, origin)).status, 403);
  const grant = await redeem(ticket, origin);
  assert.equal(grant.status, 303);
  assert.equal((await redeem(ticket, origin)).status, 403);
  const previewCookie = grant.headers["set-cookie"]![0]!.split(";")[0]!;
  const guest = await f.call(target, "/redirect", { headers: { cookie: previewCookie } });
  assert.deepEqual(guest.headers["set-cookie"], ["app=one; Path=/; SameSite=Lax"]);
  const guestCookie = guest.headers["set-cookie"]![0]!.split(";")[0]!;
  const headers = {
    cookie: [
      previewCookie,
      "__Host-abra-session=" + cookie,
      "__Host-abra-login=private",
      "abra-reserved=private",
      guestCookie,
    ].join("; "),
    authorization: "Bearer provider-only",
    "x-abra-document": "private",
  };
  const result = await f.call(target, "/data", { headers });
  assert.equal(result.status, 200);
  assert.equal(JSON.parse(result.body).headers.cookie, "app=one");
  assert.doesNotMatch(result.body, /provider-only|__Host-abra|abra-reserved|authorization|x-abra/i);
  const handshake = await upgrade(target, headers);
  assert.match(handshake, /^HTTP\/1.1 101/);
  assert.deepEqual(handshake.match(/^set-cookie:.*$/gim), ["set-cookie: app=two; Path=/"]);
  assert.equal(f.upgrades[0]?.cookie, "app=one");
  assert.doesNotMatch(
    JSON.stringify(f.upgrades),
    /provider-only|__Host-abra|abra-reserved|authorization|x-abra/i,
  );
  const declined = await upgrade(target, headers, "/decline");
  assert.match(declined, /^HTTP\/1.1 401/);
  assert.doesNotMatch(declined, /set-cookie/i);
  assert.equal(
    (await f.call(await f.gateway.address(f.target("other")), "/", { headers })).status,
    403,
  );
  assert.equal(
    (
      await f.call(target, "/save", {
        method: "POST",
        headers: { ...headers, origin: "http://other.abra.localhost" },
      })
    ).status,
    403,
  );
  sessions.revoke(session.digest);
  assert.equal((await f.call(target, "/", { headers })).status, 403);
  assert.match(await upgrade(target, headers), /^HTTP\/1.1 403/);
  assert.equal(f.upgrades.length, 1);
  const other = sessions.lookup(
    sessions.issue({ issuer: "fixture", subject: "bob", name: "Bob", groups: ["Payments"] }),
  )!;
  const otherGrant = await redeem(sessions.ticket(other.digest, host, origin), origin);
  const retained = { cookie: otherGrant.headers["set-cookie"]![0]!.split(";")[0] + "; app=one" };
  f.gateway.revoke("writer");
  assert.equal((await f.call(target, "/", { headers: retained })).status, 404);
  assert.match(await upgrade(target, retained), /^HTTP\/1.1 404/);
  assert.equal(f.upgrades.length, 1);
});
