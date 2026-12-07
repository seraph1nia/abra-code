import { inspectorUrl } from "../helpers/inspector-url.ts";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { connect, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { getCACertificates, setDefaultCACertificates } from "node:tls";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { Effect, Exit, Scope } from "effect";
import type { Page } from "playwright-core";
import { test } from "vite-plus/test";
import { launchReportBrowser } from "@abracode/report-renderer/browser";
import { SessionId } from "@abracode/contracts/identities";
import { PreviewGateway } from "../../src/sandbox/preview-gateway.ts";
import { CrewError } from "../../src/domain.ts";
import { workspaceServer } from "../../src/web/server.ts";
import { BrowserLogin, discoverIssuer } from "../../src/web/team-auth.ts";
import { TeamAccess } from "../../src/web/team-access.ts";
import { TeamSessions } from "../../src/web/team-sessions.ts";
import { WorkspaceFixture } from "../helpers/web.ts";
import { freeLoopbackPort, teamTestCertificate } from "../helpers/team-tls.ts";

const run = promisify(execFile);
import { signIn } from "../helpers/dex-browser.ts";
test.skipIf(process.env.ABRACODE_TEST_DEX !== "1")(
  "real Dex team switch, preview revocation and membership changes",
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "abra-dex-"));
    t.onTestFinished(() => rm(root, { recursive: true, force: true }));
    const port = await freeLoopbackPort();
    const origin = "http://web.abra.localhost:" + port;
    const dexPort = await freeLoopbackPort();
    const issuer = `https://127.0.0.1:${dexPort}/dex`;
    const trust = await teamTestCertificate(root);
    const originalCAs = getCACertificates("default");
    setDefaultCACertificates([...originalCAs, await readFile(trust.cert, "utf8")]);
    t.onTestFinished(() => {
      setDefaultCACertificates(originalCAs);
    });
    // Use the shipped profile with a private copy of its accounts. Keep signing keys
    // across a provider restart so the membership case exercises group selection.
    const source = (await readFile("examples/team-web/dex.yaml", "utf8"))
      .replace("http://dex.localhost:5556/dex", issuer)
      .replace(
        "http: 0.0.0.0:5556",
        "https: 0.0.0.0:5556\n  tlsCert: /etc/dex/tls.crt\n  tlsKey: /etc/dex/tls.key",
      )
      .replace("http://web.abra.localhost:4097", origin)
      .replace("type: memory", "type: sqlite3\n  config:\n    file: /tmp/abra-dex-test.sqlite");
    const file = join(root, "dex.yaml");
    await writeFile(file, source);
    const override = join(root, "compose.yaml");
    await writeFile(
      override,
      `services:
  dex:
    user: "${process.getuid!()}:${process.getgid!()}"
    ports: !override ["127.0.0.1:${dexPort}:5556"]
    volumes:
      - "${file}:/etc/dex/abra.yaml:ro"
      - "${trust.cert}:/etc/dex/tls.crt:ro"
      - "${trust.key}:/etc/dex/tls.key:ro"
`,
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
          await fetch(issuer + "/.well-known/openid-configuration").then(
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
        backend.value = {
          ...backend.value,
          session_id: backend.sessionID,
          work: {
            ...backend.value.work,
            work:
              name === "Payments"
                ? backend.value.work.work.map((row) => ({
                    ...row,
                    title: "Payments sample invoice",
                  }))
                : [],
          },
        };
        backend.work.overview = ({ issue_id }) => {
          const work = backend.value.work.work.find((row) => row.issue_id === issue_id);
          return work
            ? Effect.succeed({ work, description: "Reconcile a sample invoice.", errors: [] })
            : Effect.fail(new CrewError("ISSUE_MISSING", "Unknown issue"));
        };
        backend.work.find = ({ search, offset = 0, limit = 20 }) => {
          const entries = backend.value.work.work.filter((row) =>
            row.title.toLowerCase().includes(search?.toLowerCase() ?? ""),
          );
          return Effect.succeed({
            entries,
            total: entries.length,
            offset,
            limit,
            observed_at: backend.value.work.at,
          });
        };
        return { name, group: name, backend, sessions };
      }),
    );
    const gateway = new PreviewGateway(teams[0]!.sessions);
    t.onTestFinished(() => gateway.close());
    const sockets = new Set<Socket>();
    const guestHeaders: { transport: string; headers: import("node:http").IncomingHttpHeaders }[] =
      [];
    const guest = createServer((req, res) => {
      guestHeaders.push({ transport: "http", headers: req.headers });
      if (req.headers.host === new URL(preview).host)
        res.setHeader("set-cookie", [
          "guest-session=application; Path=/; HttpOnly; SameSite=Lax",
          "guest-wide=refused; Domain=abra.localhost; Path=/",
          "abra-internal=refused; Path=/",
        ]);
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
      guestHeaders.push({ transport: "websocket", headers: req.headers });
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
    const addressFor = (key: string) =>
      gateway.address({
        key,
        validate: async () => {},
        connect: async (signal) => {
          const socket = connect({ host: "127.0.0.1", port: address.port, signal });
          await once(socket, "connect");
          return { socket, close: () => socket.destroy() };
        },
      });
    const preview = await addressFor("payments-writer");
    const neighbor = await addressFor("payments-neighbor");
    teams[0]!.backend.preview = (id) =>
      Effect.succeed({
        state: "configured",
        message: "Available",
        url: id === "abra-web" ? preview : neighbor,
      });
    const scope = await Effect.runPromise(Scope.make());
    t.onTestFinished(() => Effect.runPromise(Scope.close(scope, Exit.void)));
    const client = await discoverIssuer(issuer, "abra-web", "local-abra-demo-client");
    const access = new TeamAccess(teams, new BrowserLogin(client, origin + "/auth/callback"));
    await Effect.runPromise(
      workspaceServer({ port, teams: access }).pipe(Effect.provideService(Scope.Scope, scope)),
    );
    const browser = await launchReportBrowser();
    t.onTestFinished(() => browser.close());
    const alice = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage(),
      bob = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
    const consoleMessages: string[] = [];
    for (const page of [alice, bob])
      page.context().on("console", (message) => consoleMessages.push(message.text()));
    await signIn(alice, origin, "alice");
    await alice.getByText("Alice · Payments").waitFor();
    await signIn(bob, origin, "bob");
    await bob.getByText("Bob · Payments").waitFor();
    for (const member of [alice, bob]) {
      await member.getByLabel("Message Abra").waitFor();
      assert.equal(await member.getByRole("button", { name: "Mark away" }).count(), 0);
      assert.equal(
        await member.evaluate(
          async () =>
            (
              await fetch("/api/presence", {
                method: "POST",
                headers: {
                  "content-type": "application/json",
                  "x-abra-document": document.querySelector<HTMLMetaElement>(
                    'meta[name="abra-session"]',
                  )!.content,
                },
                body: JSON.stringify({
                  action: "away",
                  expected_revision: 0,
                  request_id: "team-away",
                }),
              })
            ).status,
        ),
        403,
      );
    }
    const mention = "Alice: continue the Payments sample invoice in abra-web.";
    const addMessage = async (page: Page, text: string) => {
      await page.goto(origin);
      const draft = page.getByRole("textbox", { name: "Message Abra" });
      await draft.fill(text);
      const [response] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response.url().includes("/api/abra/submit") && response.request().method() === "POST",
        ),
        page.getByRole("button", { name: "Send message", exact: true }).click(),
      ]);
      assert.ok(response.ok());
      await page.getByText(text, { exact: true }).waitFor();
    };
    await addMessage(alice, mention);
    await bob.reload();
    await bob.getByText(mention, { exact: true }).waitFor();
    await bob.getByRole("button", { name: "Search", exact: true }).click();
    const finder = bob.getByRole("dialog", { name: "Search workspace" });
    await finder
      .getByRole("combobox", { name: "Search work and commands" })
      .fill("Payments sample invoice");
    await finder.getByText("Payments sample invoice", { exact: true }).waitFor();
    await bob.keyboard.press("Escape");
    await addMessage(bob, "Bob: I will continue reconciling abra-web.");
    const transcript = teams[0]!.backend.value.messages.map(({ text }) => text);
    assert.ok(
      transcript.includes(mention) &&
        transcript.includes("Bob: I will continue reconciling abra-web."),
    );
    assert.equal(teams[1]!.backend.value.messages.length, 0);
    const issueURL = inspectorUrl(origin + "/work", "abra-web", "Diff") + "#changes";
    const expectIssue = async (page: Page) => {
      await page
        .getByRole("heading", { name: "Payments sample invoice" })
        .waitFor({ timeout: 8_000 })
        .catch(async () => {
          assert.fail(
            `Issue failed to open at ${page.url()}: ${(await page.locator("body").innerText()).slice(0, 500)}`,
          );
        });
      await page.getByRole("tab", { name: "Diff", selected: true }).waitFor();
      const current = new URL(page.url());
      const expected = new URL(issueURL);
      assert.equal(current.pathname, expected.pathname);
      assert.equal(current.searchParams.get("resource"), expected.searchParams.get("resource"));
      assert.equal(current.hash, expected.hash);
    };
    await alice.goto(issueURL);
    await expectIssue(alice);
    const shared = issueURL;
    const fresh = await bob.context().newPage();
    await fresh.goto(shared);
    await expectIssue(fresh);
    await fresh.reload();
    await expectIssue(fresh);
    await fresh.close();
    const direct = await browser.newPage({ ignoreHTTPSErrors: true });
    assert.equal((await direct.goto(preview))?.status(), 403);
    const frame = "/api/preview/frame?issue_id=abra-web";
    const openViewer = async (page: Page, path = frame) => {
      const tab = await page.context().newPage();
      await tab.goto(origin + path);
      const status = tab.frameLocator("iframe").locator("output");
      await status.getByText("Connected", { exact: true }).waitFor();
      return { tab, status };
    };
    const aliceView = await openViewer(alice),
      bobView = await openViewer(bob);
    await aliceView.status.evaluate(async () => {
      const response = await fetch("/session");
      if (!response.ok) throw Error("Guest session check failed");
    });
    const neighborView = await openViewer(alice, "/api/preview/frame?issue_id=abra-neighbor");
    await neighborView.tab.close();
    for (const protocol of ["http", "websocket"])
      assert.ok(
        guestHeaders.some(
          ({ transport, headers }) =>
            transport === protocol &&
            headers.host === new URL(preview).host &&
            headers.cookie === "guest-session=application",
        ),
      );
    assert.ok(guestHeaders.some(({ headers }) => headers.host === new URL(neighbor).host));
    assert.ok(
      guestHeaders
        .filter(({ headers }) => headers.host === new URL(neighbor).host)
        .every(({ headers }) => headers.cookie === undefined),
    );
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
      ...guestHeaders.map(({ headers }) => JSON.stringify(headers)),
    ].join("\n");
    assert.ok(
      cookies.every((c) => !exposed.includes(c.value)),
      "Abra credential exposed",
    );
    assert.ok(!/eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/.test(exposed), "signed provider token exposed");
    assert.ok(guestHeaders.length >= 4);
    assert.ok(
      guestHeaders.every(
        ({ headers }) =>
          !/(?:authorization|__Host-abra|x-abra-|provider-only|ticket=)/i.test(
            JSON.stringify(headers),
          ),
      ),
    );
    await alice.getByRole("button", { name: "Sign out" }).click();
    await alice.getByRole("link", { name: "Sign in with Dex" }).waitFor();
    await aliceView.status.getByText("Closed", { exact: true }).waitFor();
    assert.equal(await bobView.status.textContent(), "Connected");
    assert.equal((await aliceView.tab.goto(preview))?.status(), 403);
    await signIn(alice, origin, "alice");
    await alice.getByText("Alice · Payments").waitFor();
    await alice.getByRole("textbox", { name: "Message Abra" }).fill("Payments private draft");
    const stale = await alice.context().newPage();
    await stale.goto(origin);
    await stale.goto(shared);
    await expectIssue(stale);
    const beforeSwitch = await stale.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
    assert.match(beforeSwitch, /Payments private draft/);
    assert.match(beforeSwitch, /abra-web/);
    const lifecycle = await stale.context().newCDPSession(stale);
    await lifecycle.send("Page.setWebLifecycleState", { state: "frozen" });
    await signIn(alice, origin, "carol", { switchAccount: true });
    await alice.getByText("Carol · Search").waitFor();
    await lifecycle.send("Page.setWebLifecycleState", { state: "active" });
    await stale.bringToFront();
    await stale
      .getByText("Carol · Search")
      .waitFor({ timeout: 8_000 })
      .catch(async () => {
        assert.fail(
          `Restored tab stopped at ${stale.url()}: ${(
            await stale
              .locator("body")
              .innerText({ timeout: 1_000 })
              .catch(() => "")
          ).slice(0, 500)}`,
        );
      });
    assert.equal(stale.url(), origin + "/");
    const persisted = await stale.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
    assert.doesNotMatch(persisted, /Payments private draft|abra-web/);
    await stale.goBack();
    await stale.getByText("Carol · Search").waitFor();
    assert.equal(await stale.getByRole("heading", { name: "Payments sample invoice" }).count(), 0);
    await stale.getByRole("button", { name: "Search", exact: true }).click();
    const picker = stale.getByRole("dialog", { name: "Search workspace" });
    const [results] = await Promise.all([
      stale.waitForResponse(
        (response) =>
          response.url().startsWith(origin + "/api/work/find") &&
          new URL(response.url()).searchParams.get("search") === "Payments sample invoice",
      ),
      picker
        .getByRole("combobox", { name: "Search work and commands" })
        .fill("Payments sample invoice"),
    ]);
    assert.equal(results.status(), 200);
    assert.deepEqual((await results.json()).entries, []);
    await alice.goto(shared);
    await alice.getByText("Carol · Search").waitFor();
    const foreign = await alice.request.get(origin + "/api/work/overview?issue_id=abra-web");
    assert.equal(foreign.status(), 404);
    assert.equal(await alice.getByRole("heading", { name: "Payments sample invoice" }).count(), 0);
    assert.equal(await alice.getByText(mention, { exact: true }).count(), 0);
    await alice.goto(origin);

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
    await signIn(direct, origin, "bob", { status: 403 });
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
