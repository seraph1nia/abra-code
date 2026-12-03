import { HttpsOrigin } from "@abracode/contracts/config/cluster-endpoints";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { connect } from "node:tls";
import { createGrpcTransport, Http2SessionManager } from "@connectrpc/connect-node";
import { createClient, type Client } from "@connectrpc/connect";
import { Data, Duration, Effect, Metric, Schema } from "effect";
import { AX } from "./protocol/generated/pkg/apis/v1alpha1/ax_pb.ts";
import release from "./release.json" with { type: "json" };

export type AxClient = Client<typeof AX>;
export interface AxIdentity {
  readonly cert: Buffer;
  readonly key: Buffer;
  readonly ca: Buffer;
  readonly servername: string;
}
export class AxTransportError extends Data.TaggedError("AxTransportError")<{
  readonly code: "AX_PROTOCOL" | "AX_TRANSPORT";
  readonly message: string;
}> {}
export const axAcquisitionDuration = Metric.histogram("abracode.ax.acquire.duration_ms", {
  boundaries: [1, 10, 100, 1000, 5000],
});

export const connectAx = Effect.fn("Ax.connect")(
  function* (endpoint: string, tls: () => AxIdentity) {
    const origin = yield* Schema.decodeEffect(HttpsOrigin)(endpoint).pipe(
      Effect.mapError(
        () => new AxTransportError({ code: "AX_TRANSPORT", message: "Invalid AX HTTPS origin" }),
      ),
    );
    const address = new URL(origin);
    const descriptor = yield* Effect.tryPromise({
      try: () => readFile(new URL("./protocol/ax.pb", import.meta.url)),
      catch: () =>
        new AxTransportError({ code: "AX_PROTOCOL", message: "AX descriptor is unavailable" }),
    });
    if (createHash("sha256").update(descriptor).digest("hex") !== release.descriptor_sha256)
      return yield* new AxTransportError({
        code: "AX_PROTOCOL",
        message: "AX descriptor differs from the pinned release",
      });
    const session = new Http2SessionManager(
      endpoint,
      { connectTimeoutMs: 5000 },
      {
        createConnection: () =>
          connect({
            ...tls(),
            rejectUnauthorized: true,
            host: address.hostname,
            port: Number(address.port || 443),
            ALPNProtocols: ["h2"],
          }),
      },
    );
    const client = createClient(
      AX,
      createGrpcTransport({
        baseUrl: endpoint,
        sessionManager: session,
        readMaxBytes: 4 * 1024 * 1024,
        writeMaxBytes: 4 * 1024 * 1024,
      }),
    );
    return { client, close: () => session.abort() };
  },
  Effect.trackDuration(axAcquisitionDuration, Duration.toMillis),
);

export type AxConnection = Effect.Success<ReturnType<typeof connectAx>>;
export const scopedAx = (endpoint: string, tls: () => AxIdentity) =>
  Effect.acquireRelease(connectAx(endpoint, tls), (connection) => Effect.sync(connection.close));
