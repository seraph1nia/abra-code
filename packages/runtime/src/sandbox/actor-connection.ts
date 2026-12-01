import { NodeHttpClient } from "@effect/platform-node";
// Bun provides a partial builtin named "undici". Use the pinned package entry for CONNECT.
import { Agent } from "undici/index.js";
import { actorRouter, connectActorTunnel } from "./actor-tunnel.ts";
import { Effect } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";
import { OpenCode } from "@opencode/client/effect";
import type { RouterIdentity } from "./credentials.ts";

export function actorClient(
  routerUrl: string,
  route: string,
  identity: RouterIdentity | (() => Promise<RouterIdentity>),
  password: string,
  assertRunningIdentity: () => Promise<void>,
  port = 80,
) {
  return Effect.gen(function* () {
    const router = yield* Effect.acquireRelease(
      Effect.sync(() => actorRouter(routerUrl, identity)),
      (client) => Effect.promise(() => client.destroy()),
    );
    const connect = () =>
      connectActorTunnel(router, route, port, assertRunningIdentity, AbortSignal.timeout(15000));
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
