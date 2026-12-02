import { clone, create, fromJsonString, toJson } from "@bufbuild/protobuf";
import { join } from "node:path";
import { Schema } from "effect";
import { sha256Json } from "../../digest.ts";
import { privateJson } from "../../sandbox/credential-material.ts";
import { EnrollmentOperation } from "./enrollment-operation.ts";
import { NativeDeployment } from "./enrollment-platform.ts";
import { controllerPrincipal } from "./enrollment-resources.ts";
import { EnrollmentNative } from "./operator-native.ts";
import { axBackendIngress as isolationTarget } from "../../sandbox/ax-boundary.ts";
import {
  AccessPolicySchema,
  BindingSchema,
  ListAtespacesResponseSchema,
} from "@abracode/ax/protocol/api/ateapi/v1/ateapi_pb";

const ingressIdentity = "spiffe://cluster.local/ns/abra-client/sa/controller";
const isolationDefault = {
  ...isolationTarget,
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

type Observation = { hash: string; uid?: string };
type Grant = {
  key: string;
  before: Observation;
  expected: string;
  read(): Promise<Observation>;
  publish(): Promise<unknown>;
};

/** Prepare all native grants before application publication. Preserve independent members. */
export async function enrollmentGrants(native: EnrollmentNative, operation: EnrollmentOperation) {
  const changes: Grant[] = [];
  const router = await native.get("deployment", "atenet-router", "ate-system");
  if (!router?.metadata.uid) throw Error("Native ingress identity unavailable");
  const spec = Schema.decodeUnknownSync(NativeDeployment)(router.spec);
  const index = spec.template.spec.containers.findIndex((c) => c.name === "atenet-router");
  const args = spec.template.spec.containers[index]?.args;
  const prefix = "--ingress-allowed-spiffe-ids=";
  const position = args?.findIndex((arg) => arg.startsWith(prefix)) ?? -1;
  if (!args || position < 0) throw Error("Native ingress declaration unavailable");
  const members = args[position].slice(prefix.length).split(",");
  const targetArgs = [...args];
  if (!members.includes(ingressIdentity))
    targetArgs[position] = prefix + [...members, ingressIdentity].join(",");
  changes.push({
    key: "native/ingress",
    before: { hash: sha256Json(args), uid: router.metadata.uid },
    expected: sha256Json(targetArgs),
    read: async () => {
      const current = await native.get("deployment", "atenet-router", "ate-system");
      const observed = Schema.decodeUnknownSync(NativeDeployment)(current?.spec);
      return {
        hash: sha256Json(
          observed.template.spec.containers.find((c) => c.name === "atenet-router")?.args,
        ),
        uid: current?.metadata.uid,
      };
    },
    publish: async () => {
      await native.k([
        "-n",
        "ate-system",
        "patch",
        "deployment/atenet-router",
        "--type=json",
        "--patch",
        JSON.stringify([
          { op: "test", path: "/metadata/resourceVersion", value: router.metadata.resourceVersion },
          {
            op: "replace",
            path: `/spec/template/spec/containers/${index}/args/${position}`,
            value: targetArgs[position],
          },
        ]),
      ]);
      await native.k(
        ["-n", "ate-system", "rollout", "status", "deployment/atenet-router", "--timeout=120s"],
        undefined,
        150000,
      );
    },
  });
  const spaces = fromJsonString(
    ListAtespacesResponseSchema,
    (await native.ate(["get", "atespaces", "-o", "json"])).toString(),
  );
  const defaultSpace = spaces.atespaces.find((space) => space.metadata?.name === "default");
  if (!defaultSpace || operation.step("native/atespace"))
    changes.push({
      key: "native/atespace",
      before: { hash: defaultSpace ? "present" : "absent", uid: defaultSpace?.metadata?.uid },
      expected: "present",
      read: async () => {
        const current = fromJsonString(
          ListAtespacesResponseSchema,
          (await native.ate(["get", "atespaces", "-o", "json"])).toString(),
        );
        const space = current.atespaces.find((s) => s.metadata?.name === "default");
        return { hash: space ? "present" : "absent", uid: space?.metadata?.uid };
      },
      publish: () => native.ate(["create", "atespace", "default"]),
    });
  const raw = defaultSpace
    ? (await native.ate(["get", "access-policy", "-a", "default", "-o", "json"])).toString().trim()
    : "";
  const policy = raw
    ? fromJsonString(AccessPolicySchema, raw)
    : create(AccessPolicySchema, { metadata: { name: "default" } });
  const member = "user:" + controllerPrincipal;
  if (
    policy.bindings.some((binding) => binding.members.includes(member) && binding.role !== "viewer")
  )
    throw Error("Routine principal has a conflicting native grant");
  const target = clone(AccessPolicySchema, policy);
  if (!target.bindings.some((binding) => binding.members.includes(member))) {
    target.bindings.push(create(BindingSchema, { role: "viewer", members: [member] }));
  }
  const beforeBindings = raw ? fromJsonString(AccessPolicySchema, raw).bindings : [];
  changes.push({
    key: "native/viewer",
    before: {
      hash: sha256Json(beforeBindings.map((b) => ({ role: b.role, members: b.members }))),
      uid: policy.metadata?.uid,
    },
    expected: sha256Json(target.bindings.map((b) => ({ role: b.role, members: b.members }))),
    read: async () => {
      const text = (await native.ate(["get", "access-policy", "-a", "default", "-o", "json"]))
        .toString()
        .trim();
      const value = text ? fromJsonString(AccessPolicySchema, text) : create(AccessPolicySchema);
      return {
        hash: sha256Json(value.bindings.map((b) => ({ role: b.role, members: b.members }))),
        uid: value.metadata?.uid,
      };
    },
    publish: async () => {
      const path = join(operation.state, "client/native-viewer.json");
      await privateJson(path, toJson(AccessPolicySchema, target));
      await native.ate([raw ? "update" : "create", "access-policy", "-a", "default", "-f", path]);
    },
  });
  const isolation = await native.get("networkpolicy", "ax-server", "ax-system");
  if (!isolation?.metadata.uid) throw Error("Native AX isolation identity unavailable");
  const body = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Json))(isolation?.spec);
  const current = { ...body, ingress: body.ingress ?? [] };
  if (
    ![
      sha256Json(isolationTarget),
      sha256Json({ ...isolationTarget, ingress: [] }),
      sha256Json(isolationDefault),
    ].includes(sha256Json(current))
  )
    throw Error("Native AX API isolation differs; inspect it explicitly");
  changes.push({
    key: "native/isolation",
    before: { hash: sha256Json(current), uid: isolation?.metadata.uid },
    expected: sha256Json(isolationTarget),
    read: async () => {
      const value = await native.get("networkpolicy", "ax-server", "ax-system");
      const observed = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Json))(
        value?.spec,
      );
      return {
        hash: sha256Json({ ...observed, ingress: observed.ingress ?? [] }),
        uid: value?.metadata.uid,
      };
    },
    publish: () =>
      native.k([
        "-n",
        "ax-system",
        "patch",
        "networkpolicy/ax-server",
        "--type=json",
        "--patch",
        JSON.stringify([
          {
            op: "test",
            path: "/metadata/resourceVersion",
            value: isolation?.metadata.resourceVersion,
          },
          { op: "replace", path: "/spec", value: isolationTarget },
        ]),
      ]),
  });
  for (const change of changes) {
    let retained = operation.step(change.key);
    if (
      retained &&
      change.key === "native/isolation" &&
      retained.expected === sha256Json({ ...isolationTarget, ingress: [] }) &&
      retained.expected === change.before.hash &&
      retained.uid === change.before.uid
    ) {
      operation.value.steps[change.key] = {
        desired: change.expected,
        before: change.before.hash,
        expected: change.expected,
        uid: retained.uid,
        complete: false,
      };
      await operation.save();
      retained = operation.step(change.key);
    }
    if (
      retained &&
      (retained.expected !== change.expected ||
        (retained.uid && retained.uid !== change.before.uid) ||
        ![retained.before, retained.expected].includes(change.before.hash))
    )
      throw Error("Pending native grant changed: " + change.key);
  }
  return async () => {
    for (const change of changes) {
      const step = await operation.prepare(
        change.key,
        change.expected,
        change.before.hash,
        change.expected,
        change.before.uid,
      );
      let observed = await change.read();
      if (step.uid && step.uid !== observed.uid)
        throw Error("Native grant resource was replaced: " + change.key);
      if (observed.hash !== step.expected) {
        if (observed.hash !== step.before)
          throw Error("Native grant changed before publication: " + change.key);
        try {
          await change.publish();
        } catch (error) {
          if ((await change.read()).hash !== step.expected) throw error;
        }
        observed = await change.read();
      }
      await operation.observed(change.key, observed.hash, observed.uid);
    }
  };
}
