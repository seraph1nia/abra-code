import { create, fromJsonString, toJson } from "@bufbuild/protobuf";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, test, vi, type TestContext } from "vite-plus/test";
import { enrollmentGrants } from "../../src/operator/ax/enrollment-grants.ts";
import { EnrollmentOperation } from "../../src/operator/ax/enrollment-operation.ts";
import { controllerPrincipal } from "../../src/operator/ax/enrollment-resources.ts";
import { nativeObject } from "../../src/operator/ax/operator-native.ts";
import { AccessPolicySchema } from "@abracode/ax/protocol/api/ateapi/v1/ateapi_pb";
import {
  enrollmentPlan,
  EnrollmentFixtureNative,
  fixtureUid,
} from "../helpers/enrollment-fixture.ts";

class GrantsNative extends EnrollmentFixtureNative {
  routerUid = fixtureUid(40);
  routerArgs = ["--ingress-allowed-spiffe-ids=spiffe://studio"];
  isolation: object = {
    podSelector: { matchLabels: { "app.kubernetes.io/name": "ax-server" } },
    policyTypes: ["Ingress"],
    ingress: [
      {
        from: [
          {
            namespaceSelector: {},
            podSelector: {
              matchExpressions: [
                { key: "ate.dev/worker-pool", operator: "DoesNotExist" },
                { key: "app", operator: "NotIn", values: ["atenet-egress"] },
              ],
            },
          },
        ],
      },
    ],
  };
  policy = create(AccessPolicySchema, {
    metadata: { name: "default", uid: fixtureUid(41) },
    bindings: [{ role: "owner", members: ["independent-studio"] }],
  });
  override async get(kind: string, name: string) {
    if (name === "atenet-router")
      return nativeObject({
        kind: "Deployment",
        metadata: { name, uid: this.routerUid, resourceVersion: "1" },
        spec: {
          template: {
            spec: {
              containers: [{ name: "atenet-router", image: "native", args: this.routerArgs }],
            },
          },
        },
      });
    if (kind === "networkpolicy")
      return nativeObject({
        kind: "NetworkPolicy",
        metadata: { name, uid: fixtureUid(42), resourceVersion: "1" },
        spec: this.isolation,
      });
    throw Error("Unexpected grant read");
  }
  override async k(args: string[]) {
    if (args.includes("rollout")) return Buffer.from("");
    const patch = JSON.parse(args.at(-1)!);
    const key = args.includes("deployment/atenet-router") ? "ingress" : "isolation";
    if (key === "ingress") this.routerArgs = [patch[1].value];
    else this.isolation = patch[1].value;
    this.writes.push(key);
    if (this.lost.delete(key)) throw Error("lost native patch reply");
    return Buffer.from("");
  }
  override async ate(args: string[]) {
    if (args[1] === "atespaces") return super.ate(args);
    if (args[0] === "get")
      return Buffer.from(JSON.stringify(toJson(AccessPolicySchema, this.policy)));
    this.policy = fromJsonString(AccessPolicySchema, await readFile(args.at(-1)!, "utf8"));
    this.writes.push("viewer");
    if (this.lost.delete("viewer")) throw Error("lost native policy reply");
    return Buffer.from("");
  }
}
async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "abra-grants-"));
  t.onTestFinished(() => rm(root, { force: true, recursive: true }));
  const native = new GrantsNative(await enrollmentPlan());
  const open = () => EnrollmentOperation.open(root, native.plan.owner, fixtureUid(1), "recipe");
  return { native, open, run: async () => (await enrollmentGrants(native, await open()))() };
}

test("native grant lost replies reconcile once and retain independent access", async (t) => {
  const f = await fixture(t);
  f.native.lost = new Set(["ingress", "viewer", "isolation"]);
  await f.run();
  await f.run();
  expect(f.native.writes).toEqual(["ingress", "viewer", "isolation"]);
  expect(f.native.routerArgs[0]).toContain("spiffe://studio");
  expect(f.native.policy.bindings).toContainEqual(
    expect.objectContaining({ members: ["independent-studio"] }),
  );
  expect(f.native.policy.bindings).toContainEqual(
    expect.objectContaining({ role: "viewer", members: ["user:" + controllerPrincipal] }),
  );
  expect(f.native.isolation).toMatchObject({
    ingress: [
      {
        from: [
          {
            namespaceSelector: { matchLabels: { "kubernetes.io/metadata.name": "abra-client" } },
            podSelector: { matchLabels: { app: "abra-controller-endpoint" } },
          },
        ],
        ports: [{ protocol: "TCP", port: 8080 }],
      },
    ],
  });
});

test("interrupted ingress, viewer and isolation receipts recover their original postcondition", async (t) => {
  for (const boundary of ["ingress", "viewer", "isolation"]) {
    const f = await fixture(t);
    // oxlint-disable-next-line typescript/unbound-method -- explicit .call retains this
    const original = EnrollmentOperation.prototype.save;
    let interrupted = false;
    const save = vi.spyOn(EnrollmentOperation.prototype, "save").mockImplementation(async function (
      this: EnrollmentOperation,
    ) {
      if (!interrupted && f.native.writes.includes(boundary)) {
        interrupted = true;
        throw Error("interrupted native receipt");
      }
      await original.call(this);
    });
    try {
      await expect(f.run()).rejects.toThrow(/interrupted/);
    } finally {
      save.mockRestore();
    }
    await f.run();
    expect(f.native.writes.filter((key) => key === boundary)).toHaveLength(1);
  }
});

test("changed native UID and conflicting native grants refuse before any further mutation", async (t) => {
  const f = await fixture(t);
  await f.run();
  const before = [...f.native.writes];
  f.native.routerUid = fixtureUid(99);
  await expect(f.run()).rejects.toThrow(/changed/);
  expect(f.native.writes).toEqual(before);
  f.native.routerUid = fixtureUid(40);
  f.native.policy.bindings.push(
    create(AccessPolicySchema, {
      bindings: [{ role: "owner", members: ["user:" + controllerPrincipal] }],
    }).bindings[0],
  );
  await expect(f.run()).rejects.toThrow(/conflicting native grant/);
  expect(f.native.writes).toEqual(before);
});
