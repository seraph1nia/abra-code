import { mkdtemp, readFile, writeFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi, type TestContext } from "vite-plus/test";
import { EnrollmentOperation } from "../../src/operator/ax/enrollment-operation.ts";
import { enrollmentPlan, EnrollmentFixture, fixtureUid } from "../helpers/enrollment-fixture.ts";
import { nativeObject } from "../../src/operator/ax/operator-native.ts";

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "abra-enrollment-"));
  t.onTestFinished(() => rm(root, { force: true, recursive: true }));
  const plan = await enrollmentPlan(),
    owner = new EnrollmentFixture(plan);
  return { root, plan, owner, run: () => owner.enrollFixture(root) };
}

test("enrollment v1 remains byte-for-byte historical and cannot publish into old state", async (t) => {
  const f = await fixture(t);
  await mkdir(join(f.root, "state/client"), { recursive: true, mode: 0o700 });
  const path = join(f.root, "state/client/ax-enrollment.json"),
    before = '{"version":1,"old":"preserve"}\n';
  await writeFile(path, before, { mode: 0o600 });
  await expect(f.run()).rejects.toThrow(/enrollment v1.*preserve/i);
  expect(await readFile(path, "utf8")).toBe(before);
  expect(f.owner.native.writes).toEqual([]);
});

test("enrollment reuses captured resources and refuses replaced UIDs without touching sentinels", async (t) => {
  const f = await fixture(t);
  await f.run();
  const writes = [...f.owner.native.writes];
  const sentinel = nativeObject({
    kind: "Namespace",
    metadata: { name: "independent", uid: fixtureUid(90) },
    preserved: true,
  });
  f.owner.native.objects.set("namespace//independent", sentinel);
  await f.run();
  expect(f.owner.native.writes).toEqual(writes);
  expect(f.owner.native.objects.get("namespace//independent")).toEqual(sentinel);
  const current = f.owner.native.objects.get("namespace//abra-client")!;
  f.owner.native.objects.set("namespace//abra-client", {
    ...current,
    metadata: { ...current.metadata, uid: fixtureUid(99) },
  });
  await expect(f.run()).rejects.toThrow(/identity\/definition conflict/);
  expect(f.owner.native.writes).toEqual(writes);
});

test("foreign application and unreceipted native profiles refuse before external publication", async (t) => {
  const f = await fixture(t);
  f.owner.native.objects.set(
    "namespace//abra-client",
    nativeObject({
      kind: "Namespace",
      metadata: { name: "abra-client", uid: fixtureUid(90), labels: {} },
    }),
  );
  await expect(f.run()).rejects.toThrow(/conflict/);
  expect(f.owner.native.writes).toEqual([]);
  f.owner.native.objects.clear();
  f.owner.native.profiles.push(
    nativeObject({
      metadata: { name: f.owner.native.plan.profile.metadata!.name, uid: fixtureUid(90) },
    }),
  );
  await expect(f.run()).rejects.toThrow();
  expect(f.owner.native.writes).toEqual([]);
});

test("lost replies recover Kubernetes, native profile and AX definitions without duplicate creation", async (t) => {
  const f = await fixture(t);
  f.owner.native.lost = new Set(["kubernetes", "profile", "shared"]);
  await f.run();
  expect(f.owner.native.profiles).toHaveLength(1);
  expect(f.owner.native.writes.filter((key) => key.startsWith("Namespace/"))).toHaveLength(1);
  expect(f.owner.native.writes.filter((key) => key === "Workspace")).toHaveLength(1);
  await f.run();
  expect(f.owner.native.profiles).toHaveLength(1);
});

test("interruption after an effect but before UID publication resumes from durable intent", async (t) => {
  for (const boundary of ["kubernetes", "profile", "shared"]) {
    const f = await fixture(t);
    // oxlint-disable-next-line typescript/unbound-method -- explicitly invoked with .call below
    const save = EnrollmentOperation.prototype.save;
    let interrupted = false;
    const spy = vi.spyOn(EnrollmentOperation.prototype, "save").mockImplementation(async function (
      this: EnrollmentOperation,
    ) {
      const effected =
        boundary === "kubernetes"
          ? f.owner.native.objects.size > 0
          : boundary === "profile"
            ? f.owner.native.profiles.length > 0
            : f.owner.native.shared.size > 0;
      if (effected && !interrupted) {
        interrupted = true;
        throw Error("interrupted receipt publication");
      }
      return save.call(this);
    });
    try {
      await expect(f.run()).rejects.toThrow(/interrupted/);
    } finally {
      spy.mockRestore();
    }
    const before = [...f.owner.native.writes];
    await f.run();
    expect(f.owner.native.writes.filter((key) => before.includes(key))).toEqual(before);
    const ledger = JSON.parse(
      await readFile(join(f.root, "state/client/enrollment-operation.json"), "utf8"),
    );
    expect(ledger.complete).toBe(true);
    expect(f.owner.native.profiles).toHaveLength(1);
  }
});

test("captured profile replacement and changed recipes refuse without adoption or new publication", async (t) => {
  const f = await fixture(t);
  await f.run();
  const writes = [...f.owner.native.writes],
    profile = f.owner.native.profiles[0];
  f.owner.native.profiles[0] = {
    ...profile,
    metadata: { ...profile.metadata, uid: fixtureUid(99) },
  };
  await expect(f.run()).rejects.toThrow(/identity\/definition conflict/);
  f.owner.native.profiles[0] = profile;
  const changed = structuredClone(f.plan);
  changed.profile.containers[0].command.push("changed");
  const owner = new EnrollmentFixture(changed, f.owner.native);
  // The concrete transport must carry the changed parsed plan too.
  Object.assign(owner.native, { plan: new EnrollmentFixture(changed).native.plan });
  await expect(owner.enrollFixture(f.root)).rejects.toThrow(/recipe|conflict/);
  expect(f.owner.native.writes).toEqual(writes);
});

test("a pending Kubernetes creation with another operation label stays unresolved", async (t) => {
  const f = await fixture(t);
  // oxlint-disable-next-line typescript/unbound-method -- explicit .call retains this
  const original = EnrollmentOperation.prototype.save;
  const save = vi.spyOn(EnrollmentOperation.prototype, "save").mockImplementation(async function (
    this: EnrollmentOperation,
  ) {
    if (f.owner.native.objects.size) throw Error("interrupted before capturing UID");
    await original.call(this);
  });
  try {
    await expect(f.run()).rejects.toThrow(/interrupted/);
  } finally {
    save.mockRestore();
  }
  const key = "namespace//abra-client",
    value = f.owner.native.objects.get(key)!;
  f.owner.native.objects.set(key, {
    ...value,
    metadata: {
      ...value.metadata,
      labels: { ...value.metadata.labels, "abra.code/enrollment-operation": "another-operation" },
    },
  });
  await expect(f.run()).rejects.toThrow(/identity\/definition conflict/);
  expect(f.owner.native.writes).toHaveLength(1);
});

test("explicit re-enrollment removes only retained forward grants and preserves role identity", async (t) => {
  const f = await fixture(t);
  const role = {
    apiVersion: "rbac.authorization.k8s.io/v1",
    kind: "Role",
    metadata: {
      name: "controller-route",
      namespace: "abra-client",
      labels: { "abra.code/owner": f.plan.owner },
    },
    rules: [
      {
        apiGroups: [""],
        resources: ["pods"],
        resourceNames: ["controller-tunnel"],
        verbs: ["get"],
      },
      {
        apiGroups: [""],
        resources: ["pods/portforward"],
        resourceNames: ["controller-tunnel"],
        verbs: ["get", "create"],
      },
    ],
  };
  const resources = f.owner.resources.bind(f.owner);
  let forward = true;
  f.owner.resources = async () => [
    ...(await resources()),
    nativeObject({ ...role, rules: forward ? role.rules : role.rules.slice(0, 1) }),
  ];
  await f.run();
  const key = "role/abra-client/controller-route";
  const uid = f.owner.native.objects.get(key)!.metadata.uid;
  forward = false;
  await f.run();
  expect(f.owner.native.objects.get(key)!.metadata.uid).toBe(uid);
  expect(f.owner.native.objects.get(key)!.rules).toEqual(role.rules.slice(0, 1));
  const writes = [...f.owner.native.writes];
  await f.run();
  expect(f.owner.native.writes).toEqual(writes);
});
