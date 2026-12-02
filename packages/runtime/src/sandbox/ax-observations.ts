import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Schema } from "effect";
import { axRelease } from "./ax-contract.ts";
import type { AxEnvironment } from "../config/contracts.ts";
import { CrewError } from "../errors.ts";
import { sha256Json } from "../digest.ts";

export const axObservationKeys = [
  "principal",
  "controller-namespace",
  "trust-role",
  "trust-binding",
  "native-ingress",
  "native-pool",
  "release-server",
  "release-api",
  "release-platform",
  "inventory-role",
  "inventory-binding",
  "controller-role",
  "controller-binding",
  "renewal-role",
  "renewal-binding",
  "ax-role",
  "ax-binding",
  "namespace-role",
  "namespace-binding",
  "observation-role",
  "observation-binding",
  "isolation",
  "credential-policy",
  "credential-provider",
  "trust",
  "viewer",
  "profile",
] as const;
export const AxEnrollment = Schema.Struct({
  version: Schema.Literal(1),
  ax_revision: Schema.Literal(axRelease.ax_revision),
  substrate_revision: Schema.Literal(axRelease.substrate_revision),
  installation_uid: Schema.String,
  atespace: Schema.String,
  principal: Schema.String,
  declarations: Schema.Array(
    Schema.Struct({
      key: Schema.String,
      kind: Schema.Literals([
        "namespace",
        "service",
        "persistentvolumeclaim",
        "workerpool",
        "serviceaccount",
        "role",
        "rolebinding",
        "clusterrole",
        "clusterrolebinding",
        "networkpolicy",
        "configmap",
        "deployment",
        "actor-template",
        "access-policy",
      ]),
      name: Schema.String,
      namespace: Schema.optional(Schema.String),
    }),
  ).check(Schema.isMaxLength(32)),
});
export const axDeclarationContent = (value: Record<string, unknown>) => {
  const { metadata, status: _status, apiVersion: _version, kind, ...content } = value;
  if (kind === "Namespace" && metadata && typeof metadata === "object" && "labels" in metadata) {
    content.labels = metadata.labels;
    if (
      "annotations" in metadata &&
      metadata.annotations &&
      typeof metadata.annotations === "object" &&
      "ax.io/substrate-version" in metadata.annotations
    )
      content.platform_version = metadata.annotations["ax.io/substrate-version"];
  }
  if (kind === "WorkerPool" && content.spec && typeof content.spec === "object") {
    const { replicas: _replicas, ...recipe } = content.spec as Record<string, unknown>;
    content.spec = recipe;
  }
  if (kind === "Deployment" && content.spec) {
    const spec = structuredClone(content.spec) as {
      template?: { metadata?: { annotations?: Record<string, string> } };
    };
    if (spec.template?.metadata?.annotations) {
      delete spec.template.metadata.annotations["kubectl.kubernetes.io/restartedAt"];
      if (!Object.keys(spec.template.metadata.annotations).length)
        delete spec.template.metadata.annotations;
    }
    content.spec = spec;
  }
  return content;
};
export async function observeAxInputs(
  e: typeof AxEnvironment.Type,
  kube: (args: string[]) => Promise<string>,
  substrate: (args: string[]) => Promise<string>,
) {
  try {
    const enrolled = Schema.decodeUnknownSync(AxEnrollment)(
      JSON.parse(await readFile(join(e.state_directory, "client/ax-enrollment.json"), "utf8")),
    );
    if (
      enrolled.installation_uid !== e.installation_uid ||
      enrolled.atespace !== e.atespace ||
      axObservationKeys.some(
        (key) => enrolled.declarations.filter((d) => d.key === key).length !== 1,
      ) ||
      new Set(enrolled.declarations.map((d) => d.key)).size !== enrolled.declarations.length
    )
      throw Error("enrollment identity");
    const who = JSON.parse(await kube(["auth", "whoami", "-o", "json"])).status.userInfo;
    if (who.username !== enrolled.principal) throw Error("principal identity");
    const declarations = [];
    for (const d of enrolled.declarations) {
      const args = [
        "get",
        d.kind,
        ...(d.kind === "access-policy" ? [] : [d.name]),
        ...(d.namespace ? ["-n", d.namespace] : []),
        "-o",
        "json",
      ];
      const value = JSON.parse(
        await (["actor-template", "access-policy"].includes(d.kind)
          ? substrate([...args, "-a", e.atespace])
          : kube(args)),
      );
      if (
        d.key === "release-platform" &&
        value.metadata.annotations?.["ax.io/substrate-version"] !== axRelease.substrate_tag
      )
        throw new CrewError(
          "AX_RELEASE_MISMATCH",
          "The observed bundled Substrate version differs from the supported AX release.",
        );
      if (
        d.key === "release-server" &&
        !value.spec?.template?.spec?.containers?.some((c: { image: string }) =>
          c.image.endsWith("@" + axRelease.ax_server_image.split("@")[1]),
        )
      )
        throw new CrewError(
          "AX_RELEASE_MISMATCH",
          "The observed AX server image differs from the qualified release.",
        );
      if (
        d.key === "release-api" &&
        !value.spec?.template?.spec?.containers?.some((c: { image: string }) =>
          c.image.endsWith("@" + axRelease.api_server_image.split("@")[1]),
        )
      )
        throw new CrewError(
          "AX_RELEASE_MISMATCH",
          "The observed native API image differs from the platform bundled with the supported AX release.",
        );
      if (d.key === "native-pool" && value.spec?.workerImage !== axRelease.worker_image)
        throw new CrewError(
          "AX_RELEASE_MISMATCH",
          "The native worker pool image differs from the bundled platform.",
        );
      if (
        d.key === "model-image" &&
        !value.spec?.template?.spec?.containers?.some(
          (c: { image: string }) => c.image === axRelease.litellm_image,
        )
      )
        throw new CrewError(
          "AX_MODEL_IMAGE_MISMATCH",
          "The configured subscription gateway image is not the qualified LiteLLM image.",
        );
      if (
        d.key === "model-image" &&
        (value.spec.replicas !== 1 || !(value.status?.availableReplicas > 0))
      )
        throw new CrewError(
          "AX_MODEL_UNAVAILABLE",
          "The configured subscription service is quiesced or unavailable. Inspect its deployment/route and explicit reauthentication requirements; no other provider was selected.",
        );
      if (
        d.key === "isolation" &&
        sha256Json({ ...value.spec, ingress: value.spec?.ingress ?? [] }) !==
          sha256Json({
            podSelector: { matchLabels: { "app.kubernetes.io/name": "ax-server" } },
            policyTypes: ["Ingress"],
            ingress: [],
          })
      )
        throw new CrewError(
          "AX_ISOLATION_REQUIRED",
          "The native AX API isolation policy changed. Run explicit enrollment to restore the controller boundary, then requalify. No new Task was admitted.",
        );
      if (
        value.metadata.name !== d.name ||
        (d.namespace && value.metadata.namespace !== d.namespace)
      )
        throw Error("declaration identity");
      if (
        d.key === "principal" &&
        (value.metadata.uid !== who.uid || value.kind !== "ServiceAccount")
      )
        throw Error("principal identity");
      declarations.push({
        key: d.key,
        uid: value.metadata.uid ?? "unversioned",
        hash: sha256Json(axDeclarationContent(value)),
      });
    }
    return {
      principal: enrolled.principal + "@" + who.uid,
      declarations: declarations.sort((a, b) => a.key.localeCompare(b.key)),
    };
  } catch (error) {
    if (error instanceof CrewError) throw error;
    throw new CrewError(
      "AX_INPUTS_UNVERIFIED",
      "AX enrollment or a named profile/access/trust declaration is missing, denied or inconsistent. Inspect client/ax-enrollment.json and its scoped read permissions; no authority was granted.",
    );
  }
}
