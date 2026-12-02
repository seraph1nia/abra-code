import { nativeEnvironment } from "../helpers/native-environment.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Socket } from "node:net";
import { test } from "vite-plus/test";
import { Client, buildConnector } from "undici/index.js";
import { Effect, Schedule } from "effect";
import { SessionId } from "@abracode/contracts/identities";
import { Ax } from "../../src/sandbox/ax.ts";
import { TaskState } from "@abracode/ax/protocol/pkg/apis/v1alpha1/task_pb";
import { nativeDomain } from "../../src/opencode/native-call.ts";

const state = process.env.ABRA_CODING_ENVIRONMENT ? nativeEnvironment().state_directory : undefined;
const template = process.env.ABRA_CODING_ENVIRONMENT;
test.skipIf(!state || !template)(
  "pinned ingress forwards an app port, streams, upgrades and wakes on reused CONNECT",
  { timeout: 120000 },
  async (t) => {
    const substrate = new Ax(nativeEnvironment());
    t.onTestFinished(async () => substrate.close());
    const actor = await substrate.provision({ preview_probe: randomUUID() }, {}, "commands");
    const sockets = new Set<Socket>();
    let connections = 0;
    const cert = await readFile(join(state!, "client/client.pem"));
    const ca = await readFile(join(state!, "client/ca.pem"));
    const connector = buildConnector({ cert, key: cert, ca, allowH2: false });
    const router = new Client(
      JSON.parse(process.env.ABRA_CODING_ENVIRONMENT!).endpoints.router.url,
      {
        connect: (options, ready) =>
          connector({ ...options, servername: "atenet-router.ate-system.svc" }, ready),
      },
    );
    const tunnel = async () => {
      const target = actor.name + ":3000";
      const result = await router.connect({
        path: target,
        headers: {
          host: target,
          "ate-target-actor": nativeEnvironment().atespace + "/" + actor.name,
        },
        signal: AbortSignal.timeout(15000),
      });
      assert.equal(result.statusCode, 200);
      assert.ok(result.socket instanceof Socket);
      connections++;
      sockets.add(result.socket);
      return result.socket;
    };
    const app = new Client("http://preview-probe.localhost:3000", {
      connect: (_options, ready) => {
        void tunnel().then(
          (socket) => ready(null, socket),
          (error: Error) => ready(error, null),
        );
      },
    });
    try {
      await substrate.resume(actor);
      const server = `
        const http = require('node:http');
        const crypto = require('node:crypto');
        const server = http.createServer((req, res) => {
          res.setHeader('content-type', 'text/plain');
          if (req.url === '/stream') {
            res.write('first\\n');
            setTimeout(() => res.end('last\\n'), 250);
          } else res.end(JSON.stringify({host: req.headers.host, origin: req.headers.origin, actor: ${JSON.stringify(actor.uid)}}));
        });
        server.on('upgrade', (req, socket) => {
          const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
          socket.write('HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\nSec-WebSocket-Accept: ' + accept + '\\r\\n\\r\\n');
          socket.write(Buffer.from([0x81, 5, ...Buffer.from('hello')]));
        });
        server.listen(3000, '0.0.0.0');
      `;
      await Effect.runPromise(
        substrate.withClient(actor, (client) =>
          Effect.gen(function* () {
            const session = nativeDomain(client.session);
            const created = yield* session
              .create({ id: SessionId.make("ses_previewprobe") })
              .pipe(Effect.retry({ times: 20, schedule: Schedule.spaced("300 millis") }));
            const source = Buffer.from(server).toString("base64");
            yield* session.shell({
              sessionID: created.id,
              command:
                "echo " +
                source +
                " | base64 -d > /tmp/preview-probe.cjs; node /tmp/preview-probe.cjs > /tmp/preview-probe.log 2>&1 < /dev/null & sleep 1",
            });
          }),
        ),
      );
      const origin = "http://preview-probe.localhost:3000";
      const first = await app.request({ path: "/", method: "GET", headers: { origin } });
      assert.equal(first.statusCode, 200);
      const observed = await first.body.json();
      assert.deepEqual(observed, {
        host: "preview-probe.localhost:3000",
        origin,
        actor: actor.uid,
      });
      const stream = await app.request({ path: "/stream", method: "GET" });
      const chunks: string[] = [];
      for await (const chunk of stream.body) chunks.push(Buffer.from(chunk).toString());
      assert.equal(chunks.join(""), "first\nlast\n");
      assert.ok(chunks.length >= 2, "response must remain streamed");
      assert.equal(connections, 1, "ordinary requests reuse CONNECT");
      const socket = await tunnel();
      const upgraded = new Promise<string>((resolve, reject) => {
        let result = "";
        socket.setTimeout(10000, () => reject(new Error("upgrade timed out")));
        socket.on("error", reject);
        socket.on("data", (data) => {
          result += data.toString();
          if (result.includes("hello")) resolve(result);
        });
      });
      socket.write(
        "GET /hmr HTTP/1.1\r\nHost: preview-probe.localhost:3000\r\nOrigin: " +
          origin +
          "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n",
      );
      assert.match(await upgraded, /^HTTP\/1.1 101 /);
      socket.destroy();
      await substrate.suspend(actor);
      const beforeWake = connections;
      const wake = await app.request({ path: "/", method: "GET", headersTimeout: 30000 });
      assert.equal(wake.statusCode, 200);
      await wake.body.dump();
      assert.equal(
        connections,
        beforeWake,
        "the retained CONNECT itself can wake a suspended actor",
      );
      assert.equal((await substrate.get(actor.name)).status.state, TaskState.RUNNING);
      const evidence = process.env.ABRACODE_TEST_EVIDENCE_DIR;
      if (evidence) {
        await mkdir(evidence, { recursive: true });
        await writeFile(
          join(evidence, "preview-ingress.json"),
          JSON.stringify(
            {
              actor,
              observed,
              streamedChunks: chunks.length,
              websocket: true,
              reusedConnectWake: true,
              connections,
              nativeVersion: "v1.0.1",
              cleanup: "actor and template retired in finally",
            },
            null,
            2,
          ),
        );
      }
    } finally {
      for (const socket of sockets) socket.destroy();
      await app.destroy();
      await router.destroy();
      await substrate.retire(actor);
    }
  },
);
