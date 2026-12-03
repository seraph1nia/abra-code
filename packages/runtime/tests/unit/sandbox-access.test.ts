import { axFixtureEnvironment } from "../helpers/ax-fixture.ts";
import assert from "node:assert/strict";
import { test, vi } from "vite-plus/test";
import { SandboxAccess } from "../../src/sandbox/access.ts";
import { NativeEndpointProbe } from "../../src/sandbox/native-endpoints.ts";
import type { RouterIdentity } from "../../src/sandbox/credentials.ts";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Effect } from "effect";
import * as axClient from "@abracode/ax";
import * as local from "../../src/sandbox/ax-local.ts";
import { createClient, createRouterTransport } from "@connectrpc/connect";
import { AX } from "@abracode/ax/protocol/pkg/apis/v1alpha1/ax_pb";
import { AbsolutePath } from "@abracode/contracts/identities";

const identity: RouterIdentity = {
  cert: Buffer.alloc(0),
  key: Buffer.alloc(0),
  ca: Buffer.alloc(0),
  servername: "fixture",
};
const environment = axFixtureEnvironment;

test("AX access shares acquisition, evicts failure, isolates endpoints and releases a late closed-owner result", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "abra-ax-access-"));
  t.onTestFinished(() => rm(root, { force: true, recursive: true }));
  await mkdir(join(root, "client"));
  for (const leaf of ["ax-client.pem", "ax-ca.pem"])
    await writeFile(join(root, "client", leaf), "fixture");
  const env = { ...environment, state_directory: AbsolutePath.make(root) };
  const owner = new SandboxAccess();
  const late = new SandboxAccess();
  t.onTestFinished(() => {
    owner.close();
    late.close();
    vi.restoreAllMocks();
  });
  owner.ready = late.ready = async () => {};
  vi.spyOn(local, "assertAxInstallation").mockResolvedValue(undefined);
  const api = createClient(
    AX,
    createRouterTransport(() => {}),
  );
  let release!: () => void;
  let acquired!: () => void;
  let gate = Promise.resolve();
  let fail = true;
  let closes = 0;
  const connect = vi.spyOn(axClient, "connectAx").mockImplementation(() =>
    Effect.gen(function* () {
      if (fail)
        return yield* new axClient.AxTransportError({
          code: "AX_TRANSPORT",
          message: "unavailable",
        });
      acquired?.();
      yield* Effect.promise(() => gate);
      return {
        client: api,
        close: () => {
          closes++;
        },
      };
    }),
  );
  await assert.rejects(owner.axReady(env), { code: "AX_TRANSPORT" });
  fail = false;
  gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    acquired = resolve;
  });
  const first = owner.axReady(env);
  const second = owner.axReady(env);
  await started;
  await vi.waitFor(() => assert.equal(owner.metrics.joined, 1));
  release();
  await Promise.all([first, second]);
  assert.equal(connect.mock.calls.length, 2);
  await owner.axReady(env);
  assert.equal(owner.metrics.reused, 1);
  await owner.axReady({
    ...env,
    endpoints: { ...env.endpoints, ax: { ...env.endpoints.ax, url: "https://127.0.0.1:30447" } },
  });
  assert.equal(owner.metrics.active, 2);
  owner.close();
  assert.equal(owner.metrics.active, 0);
  assert.equal(closes, 2);
  gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const pendingStart = new Promise<void>((resolve) => {
    acquired = resolve;
  });
  const pending = late.axReady(env);
  const rejected = assert.rejects(pending, /closed/);
  await pendingStart;
  late.close();
  release();
  await rejected;
  assert.equal(closes, 3);
  assert.equal(late.metrics.active, 0);
});

test("access ownership scopes shared material and route acquisition to one application", async () => {
  const owner = new SandboxAccess(),
    peer = new SandboxAccess();
  try {
    const material = owner.credentials(environment);
    assert.equal(owner.credentials(environment), material);
    assert.notEqual(peer.credentials(environment), material);
    const ensure = vi
      .spyOn(material, "ensure")
      .mockResolvedValue({ schema_version: 1, state: "healthy" });
    const tls = vi.spyOn(material, "identity").mockResolvedValue(identity);
    const routes = vi.spyOn(NativeEndpointProbe.prototype, "ensure").mockResolvedValue(undefined);
    const close = vi.spyOn(NativeEndpointProbe.prototype, "close");
    try {
      await Promise.all([owner.ready(environment), owner.ready(environment)]);
      assert.equal(routes.mock.instances[0], routes.mock.instances[1]);
      owner.close();
      assert.equal(close.mock.calls.length, 1);
      assert.throws(() => owner.credentials(environment), /closed/);
      assert.equal(peer.credentials(environment).state, environment.state_directory);
    } finally {
      ensure.mockRestore();
      tls.mockRestore();
      routes.mockRestore();
      close.mockRestore();
    }
  } finally {
    owner.close();
    peer.close();
  }
});

test("closing pending endpoint probes releases sockets without process exit handlers", async (t) => {
  const net = await import("node:net");
  const sockets = new Set<import("node:net").Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.onTestFinished(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const address = server.address() as import("node:net").AddressInfo;
  const endpoint = { url: "https://127.0.0.1:" + address.port, servername: "fixture" };
  const route = new NativeEndpointProbe({
    version: 1,
    ax: endpoint,
    api: endpoint,
    router: endpoint,
  });
  t.onTestFinished(() => route.close());
  const listeners = process.listenerCount("exit");
  const waiting = route.ensure(identity);
  const controller = new AbortController();
  const detached = route.ensure(identity, controller.signal);
  const canceled = assert.rejects(detached);
  controller.abort();
  await canceled;
  const rejected = assert.rejects(waiting, /unavailable/);
  route.close();
  await rejected;
  await assert.rejects(route.ensure(identity), /closed/);
  assert.equal(process.listenerCount("exit"), listeners);
});

test("closing access during credential acquisition prevents a later route connection", async () => {
  const owner = new SandboxAccess();
  const material = owner.credentials(environment);
  const ensure = vi
    .spyOn(material, "ensure")
    .mockResolvedValue({ schema_version: 1, state: "healthy" });
  let release!: (value: RouterIdentity) => void;
  let acquired!: () => void;
  const started = new Promise<void>((resolve) => (acquired = resolve));
  const tls = vi.spyOn(material, "identity").mockImplementation(() => {
    acquired();
    return new Promise<RouterIdentity>((resolve) => (release = resolve));
  });
  try {
    const waiting = owner.ready(environment);
    const rejected = assert.rejects(waiting, /closed/);
    await started;
    owner.close();
    release(identity);
    await rejected;
  } finally {
    owner.close();
    ensure.mockRestore();
    tls.mockRestore();
  }
});
