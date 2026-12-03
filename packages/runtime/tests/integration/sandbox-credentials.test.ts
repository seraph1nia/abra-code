import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, stat, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test, vi, type TestContext } from "vite-plus/test";
import { groupStopped } from "@abracode/agents/process-group";
import { Effect } from "effect";
import { AbsolutePath, LockKey } from "@abracode/contracts/identities";
import { FileLocks } from "../../src/storage/lock.ts";
import { privateIssuer } from "../helpers/private-issuer.ts";
import { IssuerCleanupUncertain } from "../../src/sandbox/private-command.ts";
import { CredentialManager } from "../../src/sandbox/credential-renewal.ts";
import {
  CredentialError,
  privateJson,
  validateCandidate,
  type CredentialEnrollment,
} from "../../src/sandbox/credential-material.ts";
import { fixtureToken, FixtureCredentialIssuer } from "../helpers/credential-renewal-fixture.ts";

const driver = "packages/runtime/tests/helpers/credential-renewal-fixture.ts";
async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "abra-credentials-"));
  t.onTestFinished(() => rm(root, { force: true, recursive: true }));
  const state = join(root, "state");
  await promisify(execFile)("openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "2",
    "-keyout",
    join(root, "key"),
    "-out",
    join(root, "ca.pem"),
    "-subj",
    "/CN=credential-test",
    "-addext",
    "basicConstraints=critical,CA:TRUE",
    "-addext",
    "subjectAltName=URI:spiffe://fixture/controller",
  ]);
  await writeFile(
    join(root, "client.pem"),
    Buffer.concat([await readFile(join(root, "key")), await readFile(join(root, "ca.pem"))]),
  );
  const enrollment: CredentialEnrollment = {
    schema_version: 1,
    cluster_uid: "cluster-one",
    kube_audience: "kube",
    router_identity: "spiffe://fixture/controller",
    principal: "system:serviceaccount:abra-client:controller",
    principal_uid: "sa-uid",
    route_pod: "controller-tunnel",
  };
  await privateJson(join(state, "client/credential-enrollment.json"), enrollment);
  let now = Date.now() / 1000;
  const clock = () => now;
  const issuer = new FixtureCredentialIssuer(root, clock);
  const manager = new CredentialManager(state, issuer, clock);
  return {
    root,
    state,
    enrollment,
    clock,
    issuer,
    manager,
    at: (value: number) => {
      now = value;
    },
    count: () => readFile(join(root, "count"), "utf8"),
  };
}

test("concurrent processes renew once and recover incomplete files without copying admin material", async (t) => {
  const f = await fixture(t);
  await Promise.all(
    Array.from({ length: 4 }, () =>
      promisify(execFile)(process.execPath, ["--import", "tsx", driver, "ensure", f.state, f.root]),
    ),
  );
  expect(await f.count()).toBe("1");
  await unlink(join(f.state, "client/kubeconfig"));
  expect((await f.manager.ensure()).state).toBe("healthy");
  for (const leaf of await readdir(join(f.state, "client"))) {
    expect((await stat(join(f.state, "client", leaf))).mode & 0o777).toBe(0o600);
    expect(await readFile(join(f.state, "client", leaf), "utf8")).not.toContain(
      "private-admin-secret",
    );
  }
  const kube = JSON.parse(await readFile(join(f.state, "client/kubeconfig"), "utf8"));
  expect(kube.users[0].user).toEqual({ tokenFile: join(f.state, "client/kube.token") });
});

test("invalid renewal preserves valid material and recovers after offline expiry", async (t) => {
  const f = await fixture(t);
  const first = await f.manager.ensure();
  const bytes = await readFile(join(f.state, "client/api.token"));
  f.at(first.renew_after! + 1);
  f.issuer.override = {
    "api.token": fixtureToken("wrong-principal", "api.ate-system.svc", f.clock()),
  };
  expect(await f.manager.ensure()).toMatchObject({
    state: "degraded",
    reason: "invalid_candidate",
    generation: first.generation,
  });
  expect(await readFile(join(f.state, "client/api.token"))).toEqual(bytes);
  f.issuer.override = {};
  f.at(first.expires_at! + 1);
  const recovered = await f.manager.ensure();
  expect(recovered.state).toBe("healthy");
  expect(recovered.generation).not.toBe(first.generation);
});

test("outage backoff persists across manager recreation and expiration", async (t) => {
  const f = await fixture(t);
  f.issuer.failure = "issuer_unavailable";
  const first = await f.manager.ensure();
  expect(first.state).toBe("waiting");
  expect(await new CredentialManager(f.state, f.issuer, f.clock).ensure()).toEqual(first);
  expect(await f.count()).toBe("1");
  f.at(first.retry_at! + 1);
  f.issuer.failure = undefined;
  const valid = await f.manager.ensure();
  f.at(valid.renew_after! + 1);
  f.issuer.failure = "issuer_unavailable";
  expect((await f.manager.ensure()).state).toBe("degraded");
  f.at(valid.expires_at! + 1);
  expect((await f.manager.ensure()).state).toBe("waiting");
});

test("identity conflicts remain terminal until explicit recovery", async (t) => {
  const f = await fixture(t);
  const first = await f.manager.ensure();
  f.at(first.renew_after! + 1);
  f.issuer.failure = "identity_conflict";
  const conflict = await f.manager.ensure();
  expect(conflict.state).toBe("identity_conflict");
  f.issuer.failure = undefined;
  f.at(f.clock() + 600);
  expect(await f.manager.ensure()).toEqual(conflict);
  expect(JSON.parse(await readFile(join(f.state, "client/metadata.json"), "utf8")).generation).toBe(
    first.generation,
  );
});

test("wrong audience, missing key and invalid connection never publish", async (t) => {
  const f = await fixture(t);
  const candidate = await f.issuer.issue(f.enrollment);
  const otherKey = generateKeyPairSync("ed25519").privateKey.export({
    type: "pkcs8",
    format: "pem",
  });
  for (const change of [
    { "api.token": fixtureToken(f.enrollment.principal, "wrong-audience", f.clock()) },
    { "client.pem": await readFile(join(f.root, "ca.pem")) },
    {
      "client.pem": Buffer.concat([Buffer.from(otherKey), await readFile(join(f.root, "ca.pem"))]),
    },
    {
      "connection.json": Buffer.from(
        '{"clusters":[{"cluster":{"server":"http://invalid","certificate-authority-data":"fixture"}}]}',
      ),
    },
  ])
    expect(() => validateCandidate({ ...candidate, ...change }, f.enrollment, f.clock())).toThrow(
      CredentialError,
    );
  await expect(readFile(join(f.state, "client/metadata.json"))).rejects.toThrow();
});

test("removed enrollment remains revoked after file restoration and explicit issuer denial", async (t) => {
  const f = await fixture(t);
  await f.manager.ensure();
  await unlink(join(f.state, "client/credential-enrollment.json"));
  expect((await f.manager.ensure()).state).toBe("enrollment_revoked");
  await privateJson(join(f.state, "client/credential-enrollment.json"), f.enrollment);
  expect((await f.manager.ensure()).state).toBe("enrollment_revoked");
  f.issuer.failure = "enrollment_revoked";
  expect((await f.manager.ensure(true)).state).toBe("enrollment_revoked");
});

test("interrupted issuer work preserves the committed private generation and releases its lock", async (t) => {
  const f = await fixture(t);
  const first = await f.manager.ensure();
  const before = await readFile(join(f.state, "client/metadata.json"), "utf8");
  let started!: () => void;
  const active = new Promise<void>((resolve) => {
    started = resolve;
  });
  const manager = new CredentialManager(
    f.state,
    {
      verify: async () => {},
      issue: async (_enrollment, signal) => {
        started();
        return new Promise((_resolve, reject) =>
          signal!.addEventListener(
            "abort",
            () => reject(new CredentialError("issuer_unavailable")),
            { once: true },
          ),
        );
      },
    },
    f.clock,
  );
  const owner = new AbortController();
  const pending = manager.ensure(true, owner.signal);
  await active;
  owner.abort();
  await expect(pending).rejects.toThrow();
  expect(await readFile(join(f.state, "client/metadata.json"), "utf8")).toBe(before);
  expect((await f.manager.ensure()).generation).toBe(first.generation);
});

test("killed lock owner releases the kernel lock and retains the committed generation", async (t) => {
  const f = await fixture(t);
  const first = await f.manager.ensure();
  const owner = spawn(process.execPath, ["--import", "tsx", driver, "hold", f.state, f.root], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.onTestFinished(async () => {
    if (owner.exitCode === null && owner.signalCode === null) {
      owner.kill("SIGKILL");
      await once(owner, "exit");
    }
  });
  await once(owner.stdout!, "data");
  const exit = once(owner, "exit");
  owner.kill("SIGKILL");
  await exit;
  expect((await new CredentialManager(f.state, f.issuer, f.clock).ensure()).generation).toBe(
    first.generation,
  );
  expect(await f.count()).toBe("1");
});

test("real issuer cancellation retains the renewal lock until descendant cleanup and preserves publication", async (t) => {
  const f = await fixture(t);
  const first = await f.manager.ensure();
  const before = await readFile(join(f.state, "client/metadata.json"), "utf8");
  const issuer = await privateIssuer(t, "descendant");
  const manager = new CredentialManager(
    f.state,
    {
      verify: async () => {},
      issue: async (_enrollment, signal) => {
        await issuer.run(signal);
        throw Error("Canceled issuer must not produce a candidate");
      },
    },
    f.clock,
  );
  const pending = manager.ensure(true, issuer.owner.signal);
  void pending.catch(() => {});
  const { group } = await issuer.started();
  let entered = false;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const competitor = new CredentialManager(
    f.state,
    {
      verify: async () => {},
      issue: async (enrollment) => {
        entered = true;
        expect(await groupStopped(group)).toBe(true);
        expect(await readFile(join(f.state, "client/metadata.json"), "utf8")).toBe(before);
        await gate;
        return f.issuer.issue(enrollment);
      },
    },
    f.clock,
  );
  t.onTestFinished(() => {
    release();
  });
  const next = competitor.ensure(true);
  void next.catch(() => {});
  issuer.owner.abort();
  await issuer.terminated();
  expect(entered).toBe(false);
  await expect(
    Effect.runPromise(
      new FileLocks(AbsolutePath.make(join(f.state, "client"))).with(
        LockKey.make("credentials"),
        () => Effect.void,
        { waitSeconds: 0 },
      ),
    ),
  ).rejects.toMatchObject({ code: "LOCKED" });
  await expect(pending).rejects.toThrow();
  await vi.waitFor(() => expect(entered).toBe(true));
  release();
  const renewed = await next;
  expect(renewed.state).toBe("healthy");
  expect(renewed.generation).not.toBe(first.generation);
});

test("cleanup uncertainty remains observable without releasing renewal ownership", async (t) => {
  const f = await fixture(t);
  const first = await f.manager.ensure();
  let confirm!: () => void;
  const stopped = new Promise<void>((resolve) => {
    confirm = resolve;
  });
  const owner = new AbortController();
  const manager = new CredentialManager(
    f.state,
    {
      verify: async () => {},
      issue: async () => {
        throw new IssuerCleanupUncertain(stopped);
      },
    },
    f.clock,
  );
  let settled = false;
  const pending = manager.ensure(true, owner.signal).finally(() => {
    settled = true;
  });
  void pending.catch(() => {});
  t.onTestFinished(async () => {
    confirm();
    await pending.catch(() => {});
  });
  await vi.waitFor(async () =>
    expect(await manager.status()).toMatchObject({
      state: "waiting",
      reason: "issuer_cleanup_uncertain",
      generation: first.generation,
    }),
  );
  owner.abort();
  expect(settled).toBe(false);
  await expect(
    Effect.runPromise(
      new FileLocks(AbsolutePath.make(join(f.state, "client"))).with(
        LockKey.make("credentials"),
        () => Effect.void,
        { waitSeconds: 0 },
      ),
    ),
  ).rejects.toMatchObject({ code: "LOCKED" });
  confirm();
  await expect(pending).rejects.toThrow();
  expect((await f.manager.ensure(true)).state).toBe("healthy");
});
