import { createHash } from "node:crypto";
import { axRelease } from "./ax-contract.ts";
import { readFileSync } from "node:fs";
import {
  createFileRegistry,
  fromBinary,
  fromJsonString,
  toJson,
  type DescMethodUnary,
  type JsonValue,
} from "@bufbuild/protobuf";
import { FileDescriptorSetSchema } from "@bufbuild/protobuf/wkt";
import { createGrpcTransport, Http2SessionManager } from "@connectrpc/connect-node";
import type { Transport } from "@connectrpc/connect";

// The checked-in descriptor is generated from AX's pinned public protobufs.
const descriptor = readFileSync(new URL("./ax-api/ax.pb", import.meta.url));
if (createHash("sha256").update(descriptor).digest("hex") !== axRelease.descriptor_sha256)
  throw Error("AX protocol descriptor differs from the qualified release");
const registry = createFileRegistry(fromBinary(FileDescriptorSetSchema, descriptor));
const service = registry.getService("ax.v1alpha1.AX");
if (!service) throw Error("Pinned AX service descriptor is missing");

/** A standard gRPC connection; resource ownership and retries belong to its caller. */
export class AxApi {
  private readonly session: Http2SessionManager;
  readonly transport: Transport;
  constructor(port: number) {
    const baseUrl = "http://127.0.0.1:" + port;
    this.session = new Http2SessionManager(baseUrl, { connectTimeoutMs: 5000 });
    this.transport = createGrpcTransport({
      baseUrl,
      sessionManager: this.session,
      readMaxBytes: 4 * 1024 * 1024,
      writeMaxBytes: 4 * 1024 * 1024,
    });
  }
  async call(name: string, input: unknown, timeout = 90000): Promise<JsonValue> {
    const method = service!.methods.find(
      (method): method is DescMethodUnary => method.name === name && method.methodKind === "unary",
    );
    if (!method) throw Error("Unsupported AX method: " + name);
    const response = await this.transport.unary(
      method,
      undefined,
      timeout,
      undefined,
      fromJsonString(method.input, JSON.stringify(input)),
    );
    return toJson(method.output, response.message);
  }
  close() {
    this.session.abort();
  }
}
