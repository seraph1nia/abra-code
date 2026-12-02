import { readFileSync } from "node:fs";
import { createServer as tcpServer, connect } from "node:net";
import { createServer as tlsServer, createSecureContext } from "node:tls";

const context = () =>
  createSecureContext({
    key: readFileSync("/tls/server.key"),
    cert: readFileSync("/tls/server.crt"),
    ca: readFileSync("/tls/ca.pem"),
  });
function bridge(client, host, port) {
  const upstream = connect(port, host);
  upstream.on("error", () => client.destroy());
  client.on("error", () => upstream.destroy());
  client.on("close", () => upstream.destroy());
  upstream.on("close", () => client.destroy());
  client.pipe(upstream).pipe(client);
}
tlsServer(
  {
    key: readFileSync("/tls/server.key"),
    cert: readFileSync("/tls/server.crt"),
    ca: readFileSync("/tls/ca.pem"),
    requestCert: true,
    rejectUnauthorized: true,
    ALPNProtocols: ["h2"],
    SNICallback: (_name, done) => {
      try {
        done(null, context());
      } catch (error) {
        done(error);
      }
    },
  },
  (client) => bridge(client, "ax-server.ax-system.svc", 8080),
).listen(8446, "0.0.0.0");
tcpServer((client) => bridge(client, "api.ate-system.svc", 443)).listen(8443, "0.0.0.0");
tcpServer((client) => bridge(client, "atenet-router.ate-system.svc", 8444)).listen(8444, "0.0.0.0");
