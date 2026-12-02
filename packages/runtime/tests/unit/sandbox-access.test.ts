import { axFixtureEnvironment } from "../helpers/ax-fixture.ts";
import assert from "node:assert/strict";
import { test, vi } from "vite-plus/test";
import { SandboxAccess } from "../../src/sandbox/access.ts";
import { NativeEndpointProbe } from "../../src/sandbox/native-endpoints.ts";
import type { RouterIdentity } from "../../src/sandbox/credentials.ts";

const identity: RouterIdentity = {
  cert: Buffer.alloc(0),
  key: Buffer.alloc(0),
  ca: Buffer.alloc(0),
  servername: "fixture",
};
const environment = axFixtureEnvironment;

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
