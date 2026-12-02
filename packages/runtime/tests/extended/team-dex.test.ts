import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { connect, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { Effect, Exit, Scope } from "effect";
import type { Page } from "playwright-core";
import { test } from "vite-plus/test";
import { launchReportBrowser } from "@abracode/report-export/browser";
import { SessionId } from "@abracode/contracts/identities";
import { PreviewGateway } from "../../src/sandbox/preview-gateway.ts";
import { workspaceServer } from "../../src/web/server.ts";
import { BrowserLogin, demoIssuer, discoverIssuer } from "../../src/web/team-auth.ts";
import { TeamAccess } from "../../src/web/team-access.ts";
import { TeamSessions } from "../../src/web/team-sessions.ts";
import { WorkspaceFixture } from "../helpers/web.ts";

const origin = "http://web.abra.localhost:4097";
const run = promisify(execFile);
async function signIn(page: Page, account: string) {
  await page.goto(origin);
  await page.getByRole("link", { name: "Sign in with Dex" }).click();
  await page.getByRole("textbox", { name: "Email Address" }).fill(account + "@example.test");
  await page.getByLabel("Password").fill("abra-demo");
  await page.getByRole("button", { name: "Login" }).click();
}
test.skipIf(process.env.ABRACODE_TEST_DEX !== "1")(
  "real Dex team switch, preview revocation and membership changes",
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "abra-dex-"));
    t.onTestFinished(() => rm(root, { recursive: true, force: true }));
    // Use the shipped profile with a private copy of its accounts. Keep signing keys
    // across a provider restart so the membership case exercises group selection.
    const source = (await readFile("examples/team-web/dex.yaml", "utf8")).replace(
      "type: memory",
      "type: sqlite3\n  config:\n    file: /tmp/abra-dex-test.sqlite",
    );
    const file = join(root, "dex.yaml");
    await writeFile(file, source);
    const override = join(root, "compose.yaml");
    await writeFile(
      override,
      JSON.stringify({ services: { dex: { volumes: [file + ":/etc/dex/abra.yaml:ro"] } } }),
    );
    const compose = (...args: string[]) =>
      run("docker", [
        "compose",
        "--profile",
        "team-web",
        "-p",
        project,
        "-f",
        resolve("compose.yaml"),
        "-f",
        override,
        ...args,
      ]);
    const project = "abra-dex-" + randomUUID();
    t.onTestFinished(async () => {
      await compose("down");
    });
    await compose("up", "-d", "dex");
    async function ready() {
      for (let i = 0; i < 80; i++) {
        if (
          await fetch(demoIssuer + "/.well-known/openid-configuration").then(
            (r) => r.ok,
            () => false,
          )
        )
          return;
        await delay(100);
      }
      throw Error("Dex discovery unavailable");
    }
    await ready();
    const teams = await Promise.all(
      ["Payments", "Search"].map(async (name) => {
        const dir = join(root, name);
        await mkdir(dir, { mode: 0o700 });
        const sessions = new TeamSessions(dir);
        t.onTestFinished(() => sessions.close());
        const backend = new WorkspaceFixture();
        Object.assign(backend, { sessionID: SessionId.make("ses_" + name) });
        backend.value = { ...backend.value, session_id: backend.sessionID };
        return { name, group: name, backend, sessions };
      }),
    );
    const gateway = new PreviewGateway(teams[0]!.sessions);
    t.onTestFinished(() => gateway.close());
    const sockets = new Set<Socket>();
    const guestHeaders: string[] = [];
    const guest = createServer((req, res) => {
      guestHeaders.push(JSON.stringify(req.headers));
      res.setHeader("content-type", "text/html");
      res.end(`<!doctype html><h1>Preview</h1><output>Opening</output><script>
    const state=document.querySelector('output'); const ws=new WebSocket('ws://'+location.host+'/live');
    ws.onopen=()=>state.textContent='Connected';ws.onclose=()=>state.textContent='Closed';
    </script>`);
    });
    guest.on("connection", (socket) => {
      sockets.add(socket);
      socket.once("close", () => sockets.delete(socket));
    });
    guest.on("upgrade", (req, socket) => {
      guestHeaders.push(JSON.stringify(req.headers));
      const accept = createHash("sha1")
        .update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
        .digest("base64");
      socket.write(
        "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: " +
          accept +
          "\r\n\r\n",
      );
      socket.on("error", () => {});
    });
    guest.listen(0, "127.0.0.1");
    await once(guest, "listening");
    t.onTestFinished(async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((done) => guest.close(() => done()));
    });
    const address = guest.address();
    assert.ok(address && typeof address !== "string");
    const preview = await gateway.address({
      key: "payments-writer",
      validate: async () => {},
      connect: async (signal) => {
        const socket = connect({ host: "127.0.0.1", port: address.port, signal });
        await once(socket, "connect");
        return { socket, close: () => socket.destroy() };
      },
    });
    teams[0]!.backend.preview = () =>
      Effect.succeed({ state: "configured", message: "Available", url: preview });
    const scope = await Effect.runPromise(Scope.make());
    t.onTestFinished(() => Effect.runPromise(Scope.close(scope, Exit.void)));
    const client = await discoverIssuer(demoIssuer, "abra-web", "local-abra-demo-client");
    const access = new TeamAccess(teams, new BrowserLogin(client, origin + "/auth/callback"));
    await Effect.runPromise(
      workspaceServer({ port: 4097, teams: access }).pipe(
        Effect.provideService(Scope.Scope, scope),
      ),
    );
    const browser = await launchReportBrowser();
    t.onTestFinished(() => browser.close());
    const alice = await (await browser.newContext()).newPage(),
      bob = await (await browser.newContext()).newPage();
    const consoleMessages: string[] = [];
    for (const page of [alice, bob])
      page.context().on("console", (message) => consoleMessages.push(message.text()));
    await signIn(alice, "alice");
    await alice.getByText("Alice · Payments").waitFor();
    await signIn(bob, "bob");
    await bob.getByText("Bob · Payments").waitFor();
    await alice.getByRole("textbox", { name: "Message Abra" }).fill("Payments private draft");
    const direct = await browser.newPage();
    assert.equal((await direct.goto(preview))?.status(), 403);
    const frame = "/api/preview/frame?issue_id=abra-web";
    const openViewer = async (page: Page) => {
      const tab = await page.context().newPage();
      await tab.goto(origin + frame);
      const status = tab.frameLocator("iframe").locator("output");
      await status.getByText("Connected", { exact: true }).waitFor();
      return { tab, status };
    };
    const aliceView = await openViewer(alice),
      bobView = await openViewer(bob);
    const cookies = (await alice.context().cookies()).filter((c) =>
      c.name.startsWith("__Host-abra-"),
    );
    assert.ok(cookies.some((c) => c.name === "__Host-abra-session"));
    assert.ok(cookies.some((c) => c.name === "__Host-abra-preview"));
    assert.ok(cookies.every((c) => c.httpOnly && c.secure && c.sameSite === "Lax"));
    const visibleState = await alice.evaluate(() =>
      JSON.stringify([localStorage, sessionStorage, document.cookie]),
    );
    const logs = await compose("logs", "dex");
    const exposed = [
      visibleState,
      logs.stdout,
      logs.stderr,
      ...consoleMessages,
      ...guestHeaders,
    ].join("\n");
    assert.ok(
      cookies.every((c) => !exposed.includes(c.value)),
      "Abra credential exposed",
    );
    assert.ok(!/eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/.test(exposed), "signed provider token exposed");
    assert.ok(guestHeaders.length >= 4);
    assert.ok(
      guestHeaders.every(
        (h) => !/(?:cookie|authorization|__Host-abra|x-abra-|provider-only|ticket=)/i.test(h),
      ),
    );
    await alice.getByRole("button", { name: "Sign out" }).click();
    await alice.getByRole("link", { name: "Sign in with Dex" }).waitFor();
    await aliceView.status.getByText("Closed", { exact: true }).waitFor();
    assert.equal(await bobView.status.textContent(), "Connected");
    assert.equal((await aliceView.tab.goto(preview))?.status(), 403);
    await signIn(alice, "carol");
    await alice.getByText("Carol · Search").waitFor();
    assert.equal((await aliceView.tab.goto(preview))?.status(), 403);
    assert.equal(await alice.getByRole("textbox", { name: "Message Abra" }).inputValue(), "");
    await alice.reload();
    await alice.getByText("Carol · Search").waitFor();
    await alice.goto(origin + "/work");
    await alice.goBack();
    await alice.getByText("Carol · Search").waitFor();
    assert.ok(
      await alice.evaluate(() => !JSON.stringify(localStorage).includes("Payments private draft")),
    );
    const before = await readFile(file, "utf8");
    await writeFile(file, before.replace(/(username: Bob[\s\S]*?groups: )\[Payments\]/, "$1[]"));
    await compose("restart", "dex");
    await ready();
    await signIn(direct, "bob");
    await direct.getByText("This account does not belong to one configured workspace.").waitFor();
    assert.equal(await bobView.status.textContent(), "Connected");
    teams[0]!.sessions.db.prepare("UPDATE sessions SET expires=?").run(Date.now() - 1);
    // Viewer authorization must check the parent session, including previously derived cookies.
    await bobView.status.getByText("Closed", { exact: true }).waitFor();
    assert.equal((await bobView.tab.goto(preview))?.status(), 403);
    await bob.reload();
    await bob.getByRole("link", { name: "Sign in with Dex" }).waitFor();
  },
);
