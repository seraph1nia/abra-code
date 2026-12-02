import { createHash } from "node:crypto";
import { axRelease } from "./ax-contract.ts";
import { readFileSync } from "node:fs";
import { AX } from "./ax-api/generated/pkg/apis/v1alpha1/ax_pb.ts";
import { createGrpcTransport, Http2SessionManager } from "@connectrpc/connect-node";
import { createClient, type Client } from "@connectrpc/connect";

// The checked-in descriptor is generated from AX's pinned public protobufs.
const descriptor = readFileSync(new URL("./ax-api/ax.pb", import.meta.url));
if (createHash("sha256").update(descriptor).digest("hex") !== axRelease.descriptor_sha256)
  throw Error("AX protocol descriptor differs from the qualified release");
export type AxClient = Client<typeof AX>;

/** A standard gRPC connection; resource ownership and retries belong to its caller. */
export class AxApi {
  private readonly session: Http2SessionManager;
  readonly client: AxClient;
  constructor(port: number) {
    const baseUrl = "http://127.0.0.1:" + port;
    this.session = new Http2SessionManager(baseUrl, { connectTimeoutMs: 5000 });
    this.client = createClient(
      AX,
      createGrpcTransport({
        baseUrl,
        sessionManager: this.session,
        readMaxBytes: 4 * 1024 * 1024,
        writeMaxBytes: 4 * 1024 * 1024,
      }),
    );
  }
  close() {
    this.session.abort();
  }
}
