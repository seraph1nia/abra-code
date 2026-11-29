import { Socket } from "node:net";
import { NodeHttpClient } from "@effect/platform-node";
// Bun provides a partial builtin named "undici". Use the pinned package entry for CONNECT.
import { Agent, Client, buildConnector } from "undici/index.js";
import { Effect } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";
import { OpenCode } from "@opencode/client/effect";
import { CrewError } from "../errors.ts";
import type { RouterIdentity } from "./credentials.ts";

export function actorClient(
  routerUrl: string,
  route: string,
  identity: RouterIdentity | (() => Promise<RouterIdentity>),
  password: string,
  assertRunningIdentity: () => Promise<void>,
) {
  return Effect.gen(function* () {
    const router = yield* Effect.acquireRelease(
      Effect.sync(
        () =>
          new Client(routerUrl, {
            allowH2: false,
            connect: (options, ready) => {
              void (async () => {
                const tls = typeof identity === "function" ? await identity() : identity;
                const connector = buildConnector({ ...tls, allowH2: false });
                connector({ ...options, servername: tls.servername }, ready);
              })().catch((error: Error) => ready(error, null));
            },
          }),
      ),
      (client) => Effect.promise(() => client.destroy()),
    );
    async function connect() {
      await assertRunningIdentity();
      const target = route.slice(route.indexOf("/") + 1) + ":80";
      const { statusCode, socket } = await router
        .connect({
          path: target,
          headers: { host: target, "ate-target-actor": route },
          signal: AbortSignal.timeout(15000),
        })
        .catch((cause: unknown) => {
          const code =
            cause instanceof Error && "code" in cause ? String(cause.code) : "connection failed";
          throw new CrewError(
            "SANDBOX_UNAVAILABLE",
            "Substrate CONNECT " + code + ". Restore the controller router port forward and retry.",
          );
        });
      try {
        if (statusCode !== 200 || !(socket instanceof Socket))
          throw new CrewError(
            "SANDBOX_IDENTITY",
            "Substrate could not bind a TCP tunnel (HTTP " +
              statusCode +
              "). Check the controller CONNECT listener and retry.",
          );
        // Native ingress routes inner requests by actor name and may resume it.
        // This recheck detects drift; CONNECT does not atomically pin an actor UID.
        await assertRunningIdentity();
        return socket;
      } catch (error) {
        socket.destroy();
        throw error;
      }
    }
    const dispatcher = yield* Effect.acquireRelease(
      Effect.sync(
        () =>
          new Agent({
            connect: (_options, ready) => {
              void connect().then(
                (socket) => ready(null, socket),
                (error: Error) => ready(error, null),
              );
            },
          }),
      ),
      (agent) => Effect.promise(() => agent.destroy()),
    );
    const http = yield* NodeHttpClient.makeUndici.pipe(
      Effect.provideService(NodeHttpClient.Dispatcher, dispatcher),
    );
    return yield* OpenCode.make({ baseUrl: "http://workspace" }).pipe(
      Effect.provideService(
        HttpClient.HttpClient,
        HttpClient.mapRequest(http, (req) =>
          HttpClientRequest.setHeader(
            req,
            "authorization",
            "Basic " + Buffer.from("opencode:" + password).toString("base64"),
          ),
        ),
      ),
    );
  });
}
