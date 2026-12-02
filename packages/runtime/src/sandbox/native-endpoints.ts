import { connect } from "node:tls";
import type { RouterIdentity } from "./credentials.ts";
import type { ClusterEndpoints } from "@abracode/contracts/config/cluster-endpoints";
import { CrewError } from "../errors.ts";

/** Verifies the two native TLS routes published by enrollment. */
export class NativeEndpointProbe {
  constructor(readonly endpoints: typeof ClusterEndpoints.Type) {}
  private readonly sockets = new Set<ReturnType<typeof connect>>();
  private closed = false;
  close() {
    this.closed = true;
    for (const socket of this.sockets) socket.destroy();
    this.sockets.clear();
  }
  async ensure(identity: RouterIdentity) {
    if (this.closed) throw new CrewError("SANDBOX_STOPPED", "Cluster access is closed");
    const probe = (endpoint: typeof this.endpoints.api) =>
      new Promise<void>((resolve, reject) => {
        const address = new URL(endpoint.url);
        const socket = connect({
          ...identity,
          rejectUnauthorized: true,
          host: address.hostname,
          port: Number(address.port || 443),
          servername: endpoint.servername,
        });
        this.sockets.add(socket);
        let settled = false;
        const finish = (error?: Error) => {
          if (settled) return;
          settled = true;
          this.sockets.delete(socket);
          socket.destroy();
          if (error || this.closed)
            reject(
              new CrewError(
                "SANDBOX_CREDENTIAL_WAIT",
                "The enrolled native TLS route is unavailable.",
              ),
            );
          else resolve();
        };
        socket.setTimeout(5000, () => finish(new Error("timeout")));
        socket.once("secureConnect", () =>
          finish(socket.authorized ? undefined : new Error("identity")),
        );
        socket.once("error", finish);
        socket.once("close", () => finish(new Error("closed")));
      });
    await Promise.all([probe(this.endpoints.api), probe(this.endpoints.router)]).catch(() => {
      throw new CrewError(
        "SANDBOX_CREDENTIAL_WAIT",
        "The enrolled native TLS route is unavailable.",
      );
    });
  }
}
