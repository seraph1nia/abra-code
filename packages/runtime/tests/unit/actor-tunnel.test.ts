import assert from "node:assert/strict";
import { createServer } from "node:http";
import { Socket } from "node:net";
import { test } from "vite-plus/test";
import { Client } from "undici/index.js";
import { connectActorTunnel } from "../../src/sandbox/actor-tunnel.ts";

async function fixture(t: { onTestFinished(cleanup: () => Promise<void>): void }) {
  const server = createServer();
  const sockets = new Set<Socket>();
  const headers: Record<string, string | string[] | undefined>[] = [];
  server.on("connect", (req, socket) => {
    headers.push(req.headers);
    socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  t.onTestFinished(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const router = new Client(`http://127.0.0.1:${address.port}`);
  t.onTestFinished(() => router.destroy());
  return { router, headers };
}
test("CONNECT checks identity before and after admission and keeps credentials out of actor routing headers", async (t) => {
  const { router, headers } = await fixture(t);
  let validations = 0;
  const socket = await connectActorTunnel(
    router,
    "abra-lightweight/writer",
    3000,
    async () => {
      validations++;
    },
    AbortSignal.timeout(5000),
  );
  t.onTestFinished(async () => {
    socket.destroy();
  });
  assert.equal(validations, 2);
  assert.equal(headers[0]["ate-target-actor"], "abra-lightweight/writer");
  assert.equal(headers[0].host, "writer:3000");
  assert.equal(headers[0].authorization, undefined);
  assert.equal(headers[0].cookie, undefined);
});
test("replacement or cancellation during CONNECT rejects the socket before returning it", async (t) => {
  const { router } = await fixture(t);
  let validations = 0;
  await assert.rejects(
    connectActorTunnel(
      router,
      "space/writer",
      80,
      async () => {
        if (++validations === 2) throw new Error("UID replaced");
      },
      AbortSignal.timeout(5000),
    ),
    /UID replaced/,
  );
  const cancellation = new AbortController();
  validations = 0;
  await assert.rejects(
    connectActorTunnel(
      router,
      "space/writer",
      80,
      async () => {
        if (++validations === 2) cancellation.abort();
      },
      cancellation.signal,
    ),
    /abort/i,
  );
});
