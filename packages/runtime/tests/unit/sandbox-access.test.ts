import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test, vi } from "vite-plus/test";
import { AbsolutePath } from "@abracode/contracts/identities";
import { SandboxAccess } from "../../src/sandbox/access.ts";
import { ControllerRoute } from "../../src/sandbox/controller-route.ts";
import type { RouterIdentity } from "../../src/sandbox/credentials.ts";

const identity: RouterIdentity = {
  cert: Buffer.alloc(0),
  key: Buffer.alloc(0),
  ca: Buffer.alloc(0),
  servername: "fixture",
};
const environment = {
  mode: "substrate" as const,
  state_directory: AbsolutePath.make("/fixture"),
  template: "fixture",
};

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
    const routes = vi.spyOn(ControllerRoute.prototype, "ensure").mockResolvedValue(undefined);
    const close = vi.spyOn(ControllerRoute.prototype, "close");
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

test("a local forward releases only its owned child and adds no process exit listeners", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "abra-route-owner-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const bin = join(root, "bin"),
    pidfile = join(root, "owned.pid");
  await mkdir(bin);
  await writeFile(join(bin, "kubectl"), `#!/bin/sh\necho $$ > '${pidfile}'\nexec sleep 60\n`, {
    mode: 0o700,
  });
  const originalPath = process.env.PATH;
  process.env.PATH = bin + ":" + originalPath;
  t.onTestFinished(async () => {
    process.env.PATH = originalPath;
  });
  const listeners = process.listenerCount("exit");
  const route = new ControllerRoute(root, 18443, 18444);
  t.onTestFinished(async () => route.close());
  // A successful probe only after the fake forward has started models native route readiness.
  const probe = vi
    .spyOn(
      route as unknown as { reachable(identity: RouterIdentity): Promise<boolean> },
      "reachable",
    )
    .mockImplementation(async () =>
      readFile(pidfile).then(
        () => true,
        () => false,
      ),
    );
  t.onTestFinished(async () => probe.mockRestore());
  await Promise.all([route.ensure(identity), route.ensure(identity)]);
  const pid = Number(await readFile(pidfile, "utf8"));
  assert.ok(pid > 1);
  route.close();
  await vi.waitFor(() => assert.throws(() => process.kill(pid, 0)), { timeout: 2000 });
  assert.equal(process.listenerCount("exit"), listeners);
  const borrowed = spawn("sleep", ["60"]);
  t.onTestFinished(async () => {
    borrowed.kill();
  });
  const shared = new ControllerRoute(root, 18443, 18444);
  t.onTestFinished(async () => shared.close());
  const reachable = vi
    .spyOn(
      shared as unknown as { reachable(identity: RouterIdentity): Promise<boolean> },
      "reachable",
    )
    .mockResolvedValue(true);
  t.onTestFinished(async () => reachable.mockRestore());
  await shared.ensure(identity);
  shared.close();
  assert.equal(process.kill(borrowed.pid!, 0), true);
  assert.equal(process.listenerCount("exit"), listeners);
});
