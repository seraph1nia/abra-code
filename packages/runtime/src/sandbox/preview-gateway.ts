import { randomUUID } from "node:crypto";
import { createServer, request, type IncomingHttpHeaders, type IncomingMessage } from "node:http";
import { type Socket } from "node:net";

export interface PreviewTunnel {
  socket: Socket;
  close(): void;
}
export interface PreviewTarget {
  key: string;
  validate(): Promise<void>;
  connect(signal: AbortSignal): Promise<PreviewTunnel>;
}
interface Entry {
  target: PreviewTarget;
  host: string;
  revoked: boolean;
  active: Set<AbortController>;
}
// Strip proxy routing and identity headers; app authorization is the app's own.
function appHeaders(headers: IncomingHttpHeaders, upgrade: boolean) {
  return Object.fromEntries(
    Object.entries(headers).filter(
      ([name]) =>
        !/^(?:ate-|x-envoy-|x-forwarded-|proxy-|forwarded$|via$)/i.test(name) &&
        (upgrade ||
          !/^(?:connection|upgrade|keep-alive|te|trailer|transfer-encoding)$/i.test(name)),
    ),
  );
}
const timeout = 6000;

/** Ephemeral loopback routes; revocation is synchronous, including pending admission. */
export class PreviewGateway {
  private readonly entries = new Map<string, Entry>();
  private readonly keys = new Map<string, Entry>();
  private readonly sockets = new Set<Socket>();
  private readonly server = createServer((req, res) => {
    void this.forward(
      req,
      false,
      (status) => {
        if (!res.headersSent)
          res.writeHead(status, { "content-type": "text/plain", "cache-control": "no-store" });
        res.end("Preview unavailable. Refresh Preview in Abra to check the current assignment.");
      },
      (socket, signal) => {
        const upstream = request({
          host: req.headers.host,
          path: req.url,
          method: req.method,
          headers: appHeaders(req.headers, false),
          createConnection: () => socket,
          signal,
        });
        upstream.on("response", (response) => {
          res.writeHead(response.statusCode ?? 502, response.headers);
          response.pipe(res);
          response.on("error", () => res.destroy());
        });
        upstream.on("error", () => {
          if (!res.headersSent) res.writeHead(503);
          res.end();
        });
        res.on("close", () => upstream.destroy());
        req.pipe(upstream);
        return new Promise<void>((resolve) => res.once("close", resolve));
      },
    );
  });
  private listening?: Promise<number>;
  private closed = false;
  constructor() {
    this.server.on("connection", (socket) => {
      this.sockets.add(socket);
      socket.once("close", () => this.sockets.delete(socket));
    });
    this.server.on("upgrade", (req, downstream, head) => {
      void this.forward(
        req,
        true,
        (status) =>
          downstream.end(`HTTP/1.1 ${status} Preview unavailable\r\nConnection: close\r\n\r\n`),
        async (socket, signal) => {
          const abort = () => downstream.destroy();
          signal.addEventListener("abort", abort, { once: true });
          try {
            const lines = Object.entries(appHeaders(req.headers, true)).flatMap(([key, value]) =>
              value === undefined
                ? []
                : (Array.isArray(value) ? value : [value]).map((v) => `${key}: ${v}`),
            );
            socket.write(`${req.method} ${req.url} HTTP/1.1\r\n${lines.join("\r\n")}\r\n\r\n`);
            if (head.length) socket.write(head);
            socket.on("error", () => downstream.destroy());
            downstream.on("error", () => socket.destroy());
            socket.pipe(downstream);
            downstream.pipe(socket);
            await new Promise<void>((resolve) => {
              downstream.once("close", resolve);
              socket.once("close", () => {
                downstream.destroy();
                resolve();
              });
            });
          } finally {
            signal.removeEventListener("abort", abort);
          }
        },
      );
    });
  }
  private listen() {
    this.listening ??= new Promise<number>((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(0, "127.0.0.1", () => {
        const address = this.server.address();
        if (!address || typeof address === "string")
          reject(new Error("Preview listener unavailable"));
        else resolve(address.port);
      });
    });
    return this.listening;
  }
  async address(target: PreviewTarget) {
    if (this.closed) throw new Error("Preview gateway closed");
    const port = await this.listen();
    if (this.closed) throw new Error("Preview gateway closed");
    let entry = this.keys.get(target.key);
    if (!entry) {
      entry = {
        target,
        host: randomUUID() + ".localhost:" + port,
        revoked: false,
        active: new Set(),
      };
      this.keys.set(target.key, entry);
      this.entries.set(entry.host, entry);
    }
    return "http://" + entry.host;
  }
  async reachable(url: string, signal: AbortSignal) {
    const address = new URL(url);
    return new Promise<boolean>((resolve) => {
      const probe = request(
        {
          hostname: "127.0.0.1",
          port: address.port,
          path: "/",
          method: "HEAD",
          headers: { host: address.host },
          signal,
        },
        (res) => {
          res.resume();
          resolve((res.statusCode ?? 503) < 502);
        },
      );
      probe.on("error", () => resolve(false));
      probe.end();
    });
  }
  revoke(key: string) {
    const entry = this.keys.get(key);
    if (!entry) return;
    entry.revoked = true;
    this.keys.delete(key);
    this.entries.delete(entry.host);
    for (const active of entry.active) active.abort();
    entry.active.clear();
  }
  private async forward(
    req: IncomingMessage,
    upgrade: boolean,
    fail: (status: number) => void,
    use: (socket: Socket, signal: AbortSignal) => Promise<void>,
  ) {
    const entry = this.entries.get(req.headers.host ?? "");
    if (!entry || entry.revoked || this.closed) {
      fail(404);
      return;
    }
    if (!req.url?.startsWith("/") || req.method === "CONNECT") {
      fail(400);
      return;
    }
    if (entry.active.size >= 32) {
      fail(503);
      return;
    }
    const controller = new AbortController();
    entry.active.add(controller);
    let tunnel: PreviewTunnel | undefined;
    const abort = () => {
      tunnel?.close();
    };
    controller.signal.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => controller.abort(), timeout);
    const disconnected = () => controller.abort();
    req.socket.once("close", disconnected);
    try {
      // Every HTTP request/upgrade checks ownership, even if a browser reuses TCP.
      await Promise.race([
        (async () => {
          await entry.target.validate();
          controller.signal.throwIfAborted();
          tunnel = await entry.target.connect(controller.signal);
          if (controller.signal.aborted) tunnel.close();
          controller.signal.throwIfAborted();
          await entry.target.validate();
          controller.signal.throwIfAborted();
        })(),
        new Promise<never>((_, reject) =>
          controller.signal.addEventListener(
            "abort",
            () => reject(new Error("Preview admission cancelled")),
            { once: true },
          ),
        ),
      ]);
      clearTimeout(timer);
      if (entry.revoked) throw new Error("Preview revoked");
      if (!upgrade) tunnel!.socket.setTimeout(0);
      await use(tunnel!.socket, controller.signal);
    } catch {
      if (!controller.signal.aborted) this.revoke(entry.target.key);
      fail(503);
    } finally {
      clearTimeout(timer);
      controller.abort();
      tunnel?.close();
      entry.active.delete(controller);
      req.socket.removeListener("close", disconnected);
    }
  }
  async close() {
    this.closed = true;
    for (const key of this.keys.keys()) this.revoke(key);
    for (const socket of this.sockets) socket.destroy();
    if (this.listening) {
      await this.listening.catch(() => {});
      await new Promise<void>((resolve) => this.server.close(() => resolve()));
    }
  }
}
