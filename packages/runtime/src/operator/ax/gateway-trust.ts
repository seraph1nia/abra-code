import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Schema } from "effect";
import { sha256Json } from "../../digest.ts";
import { applicationOwner } from "./enrollment-resources.ts";
import { nativeObject } from "./operator-native.ts";
import type { ModelGateway } from "./model-gateway.ts";

const object = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Json));
const objects = Schema.decodeUnknownSync(Schema.Array(Schema.Record(Schema.String, Schema.Json)));
const name = (value: Readonly<Record<string, Schema.Json>>) => {
  if (typeof value.name !== "string") throw Error("Native named configuration is malformed");
  return value.name;
};

/** Own only the named origin-trust additions in AX's native egress Deployment. */
async function trustPlan(gateway: ModelGateway, required: boolean) {
  const native = gateway.native;
  const desired = nativeObject({
    apiVersion: "v1",
    kind: "ConfigMap",
    metadata: {
      name: "abra-model-origin",
      namespace: "ate-system",
      labels: { [applicationOwner]: gateway.owner },
    },
    data: { "ca.pem": await readFile(join(gateway.state, "tls/ca.pem"), "utf8") },
  });
  const old = await gateway.validate(desired);
  const deployment = await native.get("Deployment", "atenet-egress", "ate-system");
  if (!deployment?.metadata.uid) {
    if (!required) return;
    throw Error("Native egress identity unavailable");
  }
  const spec = object(deployment.spec),
    template = object(spec.template),
    pod = object(template.spec);
  const containers = objects(pod.containers),
    envoy = containers.find((container) => container.name === "envoy");
  if (!envoy || typeof envoy.image !== "string")
    throw Error("Native Envoy configuration unavailable");
  const mounts = objects(envoy.volumeMounts ?? []),
    volumes = objects(pod.volumes ?? []),
    init = objects(pod.initContainers ?? []);
  const targetPath = "/etc/ssl/certs/ca-certificates.crt";
  if (mounts.some((mount) => mount.mountPath === targetPath && mount.name !== "abra-model-roots"))
    throw Error("Origin trust mount belongs to another configuration");
  const owned = new Set(["abra-model-origin", "abra-model-roots"]);
  const present = [...volumes, ...init, ...mounts].some(
    (value) => typeof value.name === "string" && owned.has(value.name),
  );
  const replacement = {
    ...pod,
    volumes: [
      ...volumes.filter((v) => !owned.has(name(v))),
      { name: "abra-model-origin", configMap: { name: "abra-model-origin" } },
      { name: "abra-model-roots", emptyDir: {} },
    ],
    initContainers: [
      ...init.filter((v) => v.name !== "abra-model-roots"),
      {
        name: "abra-model-roots",
        image: envoy.image,
        command: [
          "sh",
          "-ec",
          "cat /etc/ssl/certs/ca-certificates.crt /abra-origin/ca.pem > /abra-roots/ca-certificates.crt",
        ],
        volumeMounts: [
          { name: "abra-model-origin", mountPath: "/abra-origin", readOnly: true },
          { name: "abra-model-roots", mountPath: "/abra-roots" },
        ],
      },
    ],
    containers: containers.map((container) =>
      container !== envoy
        ? container
        : {
            ...container,
            volumeMounts: [
              ...mounts.filter((m) => m.name !== "abra-model-roots"),
              {
                name: "abra-model-roots",
                mountPath: targetPath,
                subPath: "ca-certificates.crt",
                readOnly: true,
              },
            ],
          },
    ),
  };
  const intended = nativeObject({
    ...deployment,
    spec: { ...spec, template: { ...template, spec: replacement } },
  });
  const { uid: _uid, resourceVersion: _rv, ...metadata } = intended.metadata;
  const defaulted = present ? await gateway.defaulted({ ...intended, metadata }) : undefined;
  const projection = (value: typeof deployment) => {
    const body = object(object(object(value.spec).template).spec);
    const envoy = objects(body.containers).find((container) => container.name === "envoy");
    const selected = (values: Schema.Json | undefined) =>
      objects(values ?? [])
        .filter((v) => owned.has(name(v)))
        .sort((a, b) => name(a).localeCompare(name(b)));
    return {
      volumes: selected(body.volumes),
      init: selected(body.initContainers),
      mounts: selected(envoy?.volumeMounts),
    };
  };
  if (defaulted && sha256Json(projection(deployment)) !== sha256Json(projection(defaulted)))
    throw Error(
      "Existing native origin trust configuration differs; preserve it for explicit inspection",
    );
  // All conflicts are checked before either publication.
  return async () => {
    if (!old) await native.k(["create", "-f", "-"], JSON.stringify(desired));
    if (present) return;
    await native.k([
      "-n",
      "ate-system",
      "patch",
      "deployment/atenet-egress",
      "--type=strategic",
      "--patch",
      JSON.stringify({
        metadata: {
          uid: deployment.metadata.uid,
          resourceVersion: deployment.metadata.resourceVersion,
        },
        spec: { template: { spec: replacement } },
      }),
    ]);
    await native.k(
      ["-n", "ate-system", "rollout", "status", "deployment/atenet-egress", "--timeout=120s"],
      undefined,
      130000,
    );
  };
}

export async function checkGatewayTrust(gateway: ModelGateway) {
  await trustPlan(gateway, false);
}
export async function publishGatewayTrust(gateway: ModelGateway) {
  await gateway.preflight();
  const publish = await trustPlan(gateway, true);
  if (publish) await publish();
}
