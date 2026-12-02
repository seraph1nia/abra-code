import { parseDocument } from "yaml";
import { Schema } from "effect";
import { axRelease } from "../../sandbox/ax-contract.ts";
import { privateCommand } from "../../sandbox/credential-material.ts";
import { EnrollmentNative } from "./operator-native.ts";

export const NativeDeployment = Schema.Struct({
  template: Schema.Struct({
    spec: Schema.Struct({
      containers: Schema.Array(
        Schema.Struct({
          name: Schema.String,
          image: Schema.String,
          args: Schema.optional(Schema.Array(Schema.String)),
        }),
      ),
    }),
  }),
});
const Policy = Schema.Struct({
  policies: Schema.Array(
    Schema.Struct({
      atespace: Schema.String,
      allowedNamespaces: Schema.Array(Schema.String),
      secretSelector: Schema.Struct({ matchLabels: Schema.Record(Schema.String, Schema.String) }),
    }),
  ),
});
const LocalStatus = Schema.Struct({
  state: Schema.String,
  kubeContext: Schema.String,
  host: Schema.Struct({ runtime: Schema.Literals(["docker", "podman"]) }),
  nodes: Schema.Array(Schema.String).check(Schema.isMinLength(1), Schema.isMaxLength(1)),
});

/** Read-only platform preflight. AX continues to own installation and native pools. */
export async function validateEnrollmentPlatform(native: EnrollmentNative) {
  const version = (await privateCommand([native.cli, "version"])).toString();
  if (!version.includes("ax version " + axRelease.ax_tag))
    throw Error("Incompatible AX executable");
  const namespace = await native.get("namespace", "ax-system");
  const platform = await native.get("namespace", "ate-system");
  if (
    !namespace?.metadata.uid ||
    platform?.metadata.annotations?.["ax.io/substrate-version"] !== axRelease.substrate_tag
  )
    throw Error("Start the supported stock AX-local installation explicitly");
  for (const [ns, name, image] of [
    ["ax-system", "ax-server", axRelease.ax_server_image],
    ["ate-system", "ate-api-server", axRelease.api_server_image],
  ]) {
    const deployment = await native.get("deployment", name, ns);
    const spec = Schema.decodeUnknownSync(NativeDeployment)(deployment?.spec);
    if (
      !spec.template.spec.containers.some((container) =>
        container.image.endsWith("@" + image.split("@")[1]),
      )
    )
      throw Error("Native release image differs: " + name);
  }
  const policyObject = await native.get(
    "configmap",
    "k8s-credential-provider-namespace-policy",
    "ate-system",
  );
  const data = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.String))(
    policyObject?.data,
  );
  const policy = Schema.decodeUnknownSync(Policy)(
    parseDocument(data["namespace-policy.yaml"]).toJSON(),
  );
  const grant = policy.policies.find((p) => p.atespace === "default");
  if (
    !grant ||
    !["default", "ax-system"].every((ns) => grant.allowedNamespaces.includes(ns)) ||
    grant.secretSelector.matchLabels["ax.io/credential"] !== "true"
  )
    throw Error("Native default labeled-credential grants are missing");
  const pool = await native.get("workerpool", "ax-workers", "ate-workers");
  const poolSpec = Schema.decodeUnknownSync(Schema.Struct({ workerImage: Schema.String }))(
    pool?.spec,
  );
  if (poolSpec.workerImage !== axRelease.worker_image)
    throw Error("The native worker pool differs from the bundled platform");
  const local = Schema.decodeUnknownSync(LocalStatus)(
    JSON.parse(
      (
        await privateCommand([
          "env",
          "KUBECONFIG=" + native.plan.admin_kubeconfig,
          native.cli,
          "local",
          "status",
          "--name",
          native.cluster,
          "-o",
          "json",
        ])
      ).toString(),
    ),
  );
  if (local.state !== "Running" || local.kubeContext !== native.context)
    throw Error("Selected context does not identify a running native installation");
  const node = local.nodes[0];
  const nodeId = (
    await privateCommand([local.host.runtime, "inspect", node, "--format", "{{.Id}}"])
  )
    .toString()
    .trim();
  return {
    version: 1,
    installation_uid: namespace.metadata.uid,
    cluster: native.cluster,
    context: native.context,
    runtime: local.host.runtime,
    node,
    node_id: nodeId,
    ax_tag: axRelease.ax_tag,
    substrate_tag: axRelease.substrate_tag,
    studio_tag: axRelease.studio_tag,
  };
}
