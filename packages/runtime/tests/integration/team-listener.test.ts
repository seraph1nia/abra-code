import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, realpath, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createServer as createTLS } from "node:https";
import { connect, createServer as createTCP } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "vite-plus/test";
import { PreviewGateway } from "../../src/sandbox/preview-gateway.ts";
import { TeamSessions } from "../../src/web/team-sessions.ts";
import { sha256 } from "../../src/digest.ts";
import { teamController } from "../helpers/team-controller.ts";
import { freeLoopbackPort, teamTestCertificate } from "../helpers/team-tls.ts";
import { removeFixture } from "../helpers/resources.ts";

async function listen(server: ReturnType<typeof createTCP>) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return address.port;
}

test(
  "team session stores have one web process owner and survive listener replacement",
  { timeout: 75_000 },
  async (t) => {
    const root = await mkdtemp(join(await realpath(tmpdir()), "abra-team-web-owner-"));
    t.onTestFinished(() => removeFixture(root));
    const controllers = await Promise.all(
      ["payments", "search", "alpha"].map((name) => teamController(root, name)),
    );
    t.onTestFinished(async () => {
      await Promise.all(controllers.map((c) => c.stop()));
    });
    const [payments, search, alpha] = controllers;
    assert.ok(payments && search && alpha);
    const trust = await teamTestCertificate(root);
    const oidc = createTLS(
      { key: await readFile(trust.key), cert: await readFile(trust.cert) },
      (_req, res) => {
        res.setHeader("content-type", "application/json");
        res.end(
          JSON.stringify({
            issuer,
            authorization_endpoint: issuer + "/auth",
            token_endpoint: issuer + "/token",
            jwks_uri: issuer + "/keys",
          }),
        );
      },
    );
    t.onTestFinished(() => {
      oidc.closeAllConnections();
      oidc.close();
    });
    const issuer = "https://127.0.0.1:" + (await listen(oidc));
    const writeManifest = async (label: string, teams: readonly [string, string][]) => {
      const file = join(root, label + ".json");
      await writeFile(
        file,
        JSON.stringify({
          issuer,
          clientId: "fixture",
          teams: teams.map(([name, home]) => ({ name, group: name, home })),
        }),
      );
      return file;
    };
    const main = await writeManifest("main", [
      ["Payments", payments.home],
      ["Search", search.home],
    ]);
    const overlap = await writeManifest("overlap", [
      ["Alpha", alpha.home],
      ["RenamedSearch", search.home],
    ]);
    const partial = await writeManifest("partial", [
      ["Alpha", alpha.home],
      ["RenamedPayments", payments.home],
    ]);
    await Promise.all(controllers.map((c) => c.cli("serve")));
    const start = async (manifest: string) => {
      const port = await freeLoopbackPort();
      const origin = "http://web.abra.localhost:" + port;
      const child = spawn(
        process.execPath,
        ["--import", "tsx", resolve("scripts/cli.ts"), "web", "--port", String(port), "--no-open"],
        {
          env: {
            ...process.env,
            ABRACODE_TEAM_CONFIG: manifest,
            ABRACODE_OIDC_CLIENT_SECRET: "fixture",
            NODE_EXTRA_CA_CERTS: trust.cert,
          },
        },
      );
      let output = "";
      child.stdout.on("data", (chunk) => {
        output += chunk;
      });
      child.stderr.on("data", (chunk) => {
        output += chunk;
      });
      const exit = once(child, "close").then(() => ({ code: child.exitCode, output }));
      const stop = async (signal: NodeJS.Signals = "SIGTERM") => {
        child.kill(signal);
        return exit;
      };
      t.onTestFinished(() => stop("SIGKILL").then(() => {}));
      const ready = async () => {
        for (let i = 0; i < 100; i++) {
          if (output.includes("Abra web: " + origin)) return;
          if (child.exitCode !== null) break;
          await delay(100);
        }
        assert.fail(output || "Web process failed to start");
      };
      return { origin, ready, exit, stop };
    };
    const incumbent = await start(main);
    await incumbent.ready();
    const rejected = await (await start(overlap)).exit;
    assert.notEqual(rejected.code, 0);
    assert.match(rejected.output, /already serves the session store for RenamedSearch/);
    const rejectedAgain = await (await start(partial)).exit;
    assert.notEqual(rejectedAgain.code, 0);
    assert.match(rejectedAgain.output, /already serves the session store for RenamedPayments/);
    assert.equal((await fetch(incumbent.origin + "/auth/session")).status, 200);

    const sessions = new TeamSessions(payments.directory);
    t.onTestFinished(() => {
      sessions.close();
    });
    const gateway = new PreviewGateway(sessions);
    t.onTestFinished(() => gateway.close());
    const guest = createServer((_req, res) => {
      res.write("preview open");
    });
    t.onTestFinished(() => {
      guest.closeAllConnections();
      guest.close();
    });
    const guestPort = await listen(guest);
    const preview = await gateway.address({
      key: "payments-preview",
      validate: async () => {},
      connect: async (signal) => {
        const socket = connect({ host: "127.0.0.1", port: guestPort, signal });
        await once(socket, "connect");
        return { socket, close: () => socket.destroy() };
      },
    });
    const { supervisor } = await payments.connect();
    const viewer = (name: string) => {
      const token = sessions.issue({ issuer, subject: name, name, groups: ["Payments"] });
      const { digest } = sessions.lookup(token)!;
      return {
        headers: {
          cookie: "__Host-abra-session=" + token,
          "x-abra-document": sha256("document:" + digest),
        },
        previewCookie:
          "__Host-abra-preview=" +
          sessions.redeem(
            sessions.ticket(digest, new URL(preview).host, incumbent.origin),
            new URL(preview).host,
            incumbent.origin,
          ),
      };
    };
    const alice = viewer("Alice"),
      bob = viewer("Bob");
    const open = async (url: string, headers: HeadersInit, body?: unknown) => {
      const abort = new AbortController();
      t.onTestFinished(() => {
        abort.abort();
      });
      const res = await fetch(url, {
        signal: abort.signal,
        headers,
        ...(body !== undefined && { method: "POST", body: JSON.stringify(body) }),
      });
      assert.equal(res.status, 200);
      const reader = res.body!.getReader();
      assert.equal((await reader.read()).done, false);
      let ended = false;
      const closed = (async () => {
        try {
          while (!(await reader.read()).done) {
            /* drain buffered frames */
          }
        } finally {
          ended = true;
        }
      })().catch(() => {});
      return { closed, ended: () => ended };
    };
    const streams = (identity: typeof alice) =>
      Promise.all([
        open(
          incumbent.origin + "/api/copilotkit/agent/abra/connect",
          {
            ...identity.headers,
            origin: incumbent.origin,
            accept: "text/event-stream",
            "content-type": "application/json",
          },
          {
            threadId: supervisor.id,
            runId: "observe",
            messages: [],
            context: [],
            tools: [],
            forwardedProps: {},
          },
        ),
        open(preview, { cookie: identity.previewCookie }),
      ]);
    const [aliceStreams, bobStreams] = await Promise.all([streams(alice), streams(bob)]);
    const logout = await fetch(incumbent.origin + "/auth/logout", {
      method: "POST",
      headers: { ...alice.headers, origin: incumbent.origin },
      redirect: "manual",
    });
    assert.equal(logout.status, 303);
    await Promise.all(aliceStreams.map((stream) => stream.closed));
    assert.ok(bobStreams.every((stream) => !stream.ended()));
    await incumbent.stop();
    const graceful = await start(main);
    await graceful.ready();
    await graceful.stop("SIGKILL");
    const abrupt = await start(main);
    await abrupt.ready();
    assert.equal(
      (await fetch(abrupt.origin + "/api/settings/repositories", { headers: alice.headers }))
        .status,
      401,
    );
    assert.equal(
      (await fetch(abrupt.origin + "/api/settings/repositories", { headers: bob.headers })).status,
      200,
    );
    await abrupt.stop();
  },
);
