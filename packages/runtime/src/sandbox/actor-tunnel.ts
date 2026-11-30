import { Socket } from "node:net";
// Use the pinned package entry: Bun's partial builtin does not implement this CONNECT contract.
import { Client, buildConnector } from "undici/index.js";
import type { RouterIdentity } from "./credentials.ts";
import { CrewError } from "../errors.ts";

export function actorRouter(
  url: string,
  identity: RouterIdentity | (() => Promise<RouterIdentity>),
) {
  return new Client(url, {
    allowH2: false,
    connect: (options, ready) => {
      void (async () => {
        const tls = typeof identity === "function" ? await identity() : identity;
        buildConnector({ ...tls, allowH2: false })(
          { ...options, servername: tls.servername },
          ready,
        );
      })().catch((error: Error) => ready(error, null));
    },
  });
}

/** Shared mTLS CONNECT primitive. No native Basic auth or application headers cross this boundary. */
export async function connectActorTunnel(
  router: Client,
  route: string,
  port: number,
  assertIdentity: () => Promise<void>,
  signal: AbortSignal,
) {
  await assertIdentity();
  signal.throwIfAborted();
  const target = route.slice(route.indexOf("/") + 1) + ":" + port;
  const result = await router
    .connect({ path: target, headers: { host: target, "ate-target-actor": route }, signal })
    .catch(() => {
      throw new CrewError(
        "SANDBOX_UNAVAILABLE",
        "Substrate CONNECT unavailable. Check the authenticated controller route.",
      );
    });
  const socket = result.socket;
  const abort = () => socket.destroy();
  signal.addEventListener("abort", abort, { once: true });
  try {
    if (result.statusCode !== 200 || !(socket instanceof Socket))
      throw new CrewError("SANDBOX_IDENTITY", "Substrate could not bind an actor TCP tunnel");
    // Inner requests route by name and can resume it. This is drift detection, not atomic UID pinning.
    await assertIdentity();
    signal.throwIfAborted();
    return socket;
  } catch (error) {
    socket.destroy();
    throw error;
  } finally {
    signal.removeEventListener("abort", abort);
  }
}
