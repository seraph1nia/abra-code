import { connect } from "node:tls";
import type { RouterIdentity } from "./credentials.ts";
import type { ClusterEndpoints } from "@abracode/contracts/config/cluster-endpoints";
import { Clock, Effect } from "effect";
import { CrewError } from "../errors.ts";

/** Verifies the two native TLS routes published by enrollment. */
export class NativeEndpointProbe {
  constructor(
    readonly endpoints: typeof ClusterEndpoints.Type,
    private readonly clock?: Clock.Clock,
  ) {}
  private readonly sockets = new Set<ReturnType<typeof connect>>();
  private closed = false;
  close() {
    this.closed = true;
    for (const socket of this.sockets) socket.destroy();
    this.sockets.clear();
  }
  ensure(identity: RouterIdentity, signal?: AbortSignal) {
    const unavailable = () =>
      new CrewError("SANDBOX_CREDENTIAL_WAIT", "The enrolled native TLS route is unavailable.");
    const probe = (endpoint: typeof this.endpoints.api) =>
      Effect.acquireUseRelease(
        Effect.try({
          try: () => {
            const address = new URL(endpoint.url);
            const socket = connect({
              ...identity,
              rejectUnauthorized: true,
              host: address.hostname,
              port: Number(address.port || 443),
              servername: endpoint.servername,
            });
            this.sockets.add(socket);
            return socket;
          },
          catch: unavailable,
        }),
        (socket) =>
          Effect.callback<void, CrewError>((resume) => {
            socket.once("secureConnect", () =>
              resume(socket.authorized && !this.closed ? Effect.void : Effect.fail(unavailable())),
            );
            socket.once("error", () => resume(Effect.fail(unavailable())));
            socket.once("close", () => resume(Effect.fail(unavailable())));
          }),
        (socket) =>
          Effect.sync(() => {
            this.sockets.delete(socket);
            socket.destroy();
          }),
      );
    const effect = Effect.suspend(() =>
      this.closed
        ? Effect.fail(new CrewError("SANDBOX_STOPPED", "Cluster access is closed"))
        : Effect.all([probe(this.endpoints.api), probe(this.endpoints.router)], {
            concurrency: "unbounded",
          }).pipe(Effect.asVoid),
    ).pipe(
      Effect.timeoutOrElse({ duration: "5 seconds", orElse: () => Effect.fail(unavailable()) }),
    );
    return Effect.runPromise(
      this.clock ? Effect.provideService(effect, Clock.Clock, this.clock) : effect,
      { signal },
    );
  }
}
