import { request, ServerResponse, type IncomingHttpHeaders, type IncomingMessage } from "node:http";
import type { Socket } from "node:net";
import type { Duplex } from "node:stream";

// Strip proxy routing and identity headers; app authorization is the app's own.
export function appHeaders(headers: IncomingHttpHeaders, upgrade: boolean, team = false) {
  const forwarded: IncomingHttpHeaders = Object.fromEntries(
    Object.entries(headers).filter(
      ([name]) =>
        !/^(?:ate-|x-envoy-|x-forwarded-|proxy-|forwarded$|via$)/i.test(name) &&
        (upgrade ||
          !/^(?:connection|upgrade|keep-alive|te|trailer|transfer-encoding)$/i.test(name)),
    ),
  );
  if (team) {
    delete forwarded.authorization;
    for (const name of Object.keys(forwarded)) {
      if (name.startsWith("x-abra-")) delete forwarded[name];
    }
    const cookies = forwarded.cookie
      ?.split(";")
      .map((part) => part.trim())
      .filter(guestCookie);
    if (cookies?.length) forwarded.cookie = cookies.join("; ");
    else delete forwarded.cookie;
  }
  return forwarded;
}
function guestCookie(value: string) {
  const name = /^([!#$%&'*+.^_`|~\da-z-]+)\s*=/i.exec(value.trim())?.[1];
  return !!name && !/^(?:__Host-|__Secure-)?abra-/i.test(name);
}
export function teamResponseHeaders(headers: IncomingHttpHeaders) {
  headers["cache-control"] = "no-store";
  delete headers["clear-site-data"];
  const cookies = headers["set-cookie"]?.filter(
    (value) => guestCookie(value) && !/;\s*domain\s*=/i.test(value),
  );
  if (cookies?.length) headers["set-cookie"] = cookies;
  else delete headers["set-cookie"];
  return headers;
}
export function headerLines(headers: IncomingHttpHeaders) {
  return Object.entries(headers)
    .flatMap(([name, value]) =>
      value === undefined
        ? []
        : (Array.isArray(value) ? value : [value]).map((v) => `${name}: ${v}`),
    )
    .join("\r\n");
}

export function teamUpgrade(
  req: IncomingMessage,
  downstream: Duplex,
  socket: Socket,
  head: Buffer,
  signal: AbortSignal,
) {
  // Let HTTP parse the handshake before it becomes a raw WebSocket tunnel.
  const upstream = request({
    host: req.headers.host,
    path: req.url,
    method: req.method,
    headers: appHeaders(req.headers, true, true),
    createConnection: () => socket,
    signal,
  });
  upstream.on("upgrade", (response, tunnel, buffered) => {
    const headers = headerLines(teamResponseHeaders(response.headers));
    downstream.write(`HTTP/1.1 101 Switching Protocols\r\n${headers}\r\n\r\n`);
    if (buffered.length) downstream.write(buffered);
    if (head.length) tunnel.write(head);
    tunnel.pipe(downstream);
    downstream.pipe(tunnel);
  });
  upstream.on("response", (response) => {
    const reply = new ServerResponse(req);
    reply.assignSocket(req.socket);
    reply.setHeader("connection", "close");
    const headers = teamResponseHeaders(response.headers);
    delete headers.connection;
    reply.writeHead(response.statusCode ?? 502, headers);
    response.pipe(reply);
    reply.once("finish", () => downstream.end());
    response.on("error", () => downstream.destroy());
  });
  upstream.on("error", () => downstream.destroy());
  upstream.end();
}
