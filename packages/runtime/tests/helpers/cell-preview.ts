import { createServer } from "node:http";
import { connect } from "node:net";
import { once } from "node:events";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { PreviewGateway } from "../../src/sandbox/preview-gateway.ts";
import type { TeamSessions } from "../../src/web/team-sessions.ts";

/** Guest HTTP/WebSocket fixture only; controller/work reads remain actual native RPC. */
export async function cellPreview(sessions: TeamSessions, validate: () => Promise<void>) {
  const sockets = new Set<import("node:stream").Duplex>(),
    headers: unknown[] = [];
  const guest = createServer((req, res) => {
    headers.push(req.headers);
    res.setHeader("content-type", "text/html");
    res.end(
      `<!doctype html><h1>Owned cell preview fixture</h1><output>Opening</output><script>const s=document.querySelector('output'),w=new WebSocket('ws://'+location.host+'/live');w.onopen=()=>s.textContent='Connected';w.onclose=()=>s.textContent='Closed';</script>`,
    );
  });
  guest.on("upgrade", (req, socket) => {
    headers.push(req.headers);
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    const accept = createHash("sha1")
      .update(String(req.headers["sec-websocket-key"]) + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
      .digest("base64");
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " +
        accept +
        "\r\n\r\n",
    );
    socket.on("data", () => {});
  });
  guest.listen(0, "127.0.0.1");
  await once(guest, "listening");
  const address = guest.address();
  assert.ok(address && typeof address !== "string");
  const gateway = new PreviewGateway(sessions);
  const url = await gateway.address({
    key: "owned-cell-preview",
    validate,
    connect: async (signal) => {
      const socket = connect({ host: "127.0.0.1", port: address.port, signal });
      await once(socket, "connect");
      return { socket, close: () => socket.destroy() };
    },
  });
  return {
    url,
    headers,
    close: async () => {
      await gateway.close();
      for (const socket of sockets) socket.destroy();
      guest.closeAllConnections();
      await new Promise<void>((done) => guest.close(() => done()));
    },
  };
}
