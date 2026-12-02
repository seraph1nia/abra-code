import { fromJsonString, toJson } from "@bufbuild/protobuf";
import { Schema } from "effect";
import { canonicalJSON } from "../../presentation/identity.ts";
import { AxEnvironment } from "../../config/contracts.ts";
import { axRelease } from "../../sandbox/ax-contract.ts";
import { AxEnrollment, validateAxPublicInputs } from "../../sandbox/ax-inputs.ts";
import {
  ActorTemplateSchema,
  SnapshotFidelity,
} from "@abracode/ax/protocol/api/ateapi/v1/ateapi_pb";
import { WorkspaceSchema } from "@abracode/ax/protocol/pkg/apis/v1alpha1/workspace_pb";
import { GatewaySchema } from "@abracode/ax/protocol/pkg/apis/v1alpha1/gateway_pb";

const Plan = Schema.Struct({
  release: Schema.Json,
  endpoint_host: Schema.optional(Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9.-]+$/))),
  endpoint_ports: Schema.optional(
    Schema.Struct({
      ax: Schema.Int.check(Schema.isBetween({ minimum: 30000, maximum: 32767 })),
      api: Schema.Int.check(Schema.isBetween({ minimum: 30000, maximum: 32767 })),
      router: Schema.Int.check(Schema.isBetween({ minimum: 30000, maximum: 32767 })),
    }),
  ),

  owner: Schema.String.check(Schema.isPattern(/^[a-z0-9-]{3,48}$/)),
  admin_kubeconfig: Schema.String,
  ax_cli: Schema.optional(Schema.String),
  ate_cli: Schema.optional(Schema.String),
  cluster: Schema.optional(Schema.String),
  context: Schema.optional(Schema.String),
  atespace: Schema.optional(Schema.Literal("default")),
  profile: Schema.Json,
  workspace: Schema.Json,
  gateway: Schema.Json,
  verification_gateway: Schema.optional(Schema.Json),
  providers: Schema.Record(Schema.String, Schema.Json),
  trust_configmaps: Schema.optional(Schema.Array(Schema.String)),
  model_access: Schema.optional(Schema.Literals(["subscription", "direct"])),
  ports: Schema.optional(
    Schema.Struct({
      ax_port: Schema.Int,
      api_port: Schema.optional(Schema.Int),
      router_port: Schema.optional(Schema.Int),
      preview_port: Schema.optional(Schema.Int),
    }),
  ),
  declarations: Schema.optional(AxEnrollment.fields.declarations),
});

function decodePlan(value: unknown) {
  const plan = Schema.decodeUnknownSync(Plan, { onExcessProperty: "error", reportInput: false })(
    value,
  );
  if (canonicalJSON(plan.release) !== canonicalJSON(axRelease))
    throw Error("Use the supported AX release contract");
  const profile = fromJsonString(ActorTemplateSchema, JSON.stringify(plan.profile));
  const workspace = fromJsonString(WorkspaceSchema, JSON.stringify(plan.workspace));
  const gateway = fromJsonString(GatewaySchema, JSON.stringify(plan.gateway));
  const verification_gateway =
    plan.verification_gateway === undefined
      ? undefined
      : fromJsonString(GatewaySchema, JSON.stringify(plan.verification_gateway));
  if (
    profile.snapshotConfig?.preferredFidelity !== SnapshotFidelity.MEMORY ||
    !profile.metadata?.name ||
    !/@sha256:[a-f0-9]{64}$/.test(profile.containers[0]?.image ?? "")
  )
    throw Error("The approved memory profile requires an immutable worker image");
  if (workspace.spec?.profile?.ateTemplate?.name !== profile.metadata.name)
    throw Error("Workspace must inherit the declared memory profile");
  const ports = plan.ports ?? { ax_port: 18446, api_port: 18443, router_port: 18444 };
  const environment = Schema.decodeUnknownSync(AxEnvironment)({
    mode: "ax",
    state_directory: "/private/validation-only",
    installation_uid: "00000000-0000-4000-8000-000000000001",
    atespace: "default",
    workspace: workspace.metadata?.name,
    gateway: gateway.metadata?.name,
    ...(verification_gateway && { verification_gateway: verification_gateway.metadata?.name }),
    access_boundary: "isolated-installation",
    ...ports,
    endpoints: undefined,
  });
  validateAxPublicInputs(environment, plan.providers);
  for (const resource of [workspace, gateway, verification_gateway].filter((r) => r !== undefined))
    if (resource.metadata?.atespace && resource.metadata.atespace !== "default")
      throw Error("Shared resources must use the enrolled atespace");
  const endpoint_ports = plan.endpoint_ports ?? { ax: 30446, api: 30443, router: 30444 };
  if (new Set(Object.values(endpoint_ports)).size !== 3) throw Error("Endpoint ports must differ");
  return { ...plan, endpoint_ports, ports, profile, workspace, gateway, verification_gateway };
}

export type AxEnrollmentPlan = ReturnType<typeof decodePlan>;
export function parseAxEnrollmentPlan(value: unknown): AxEnrollmentPlan {
  const parsed = decodePlan(value);
  enrollmentDeclarations(parsed);
  return parsed;
}
export function enrollmentDefinitions(plan: AxEnrollmentPlan) {
  return {
    profile: toJson(ActorTemplateSchema, plan.profile),
    workspace: toJson(WorkspaceSchema, plan.workspace),
    gateway: toJson(GatewaySchema, plan.gateway),
    verification_gateway:
      plan.verification_gateway && toJson(GatewaySchema, plan.verification_gateway),
  };
}

export function enrollmentDeclarations(plan: AxEnrollmentPlan) {
  const declarations: Array<(typeof AxEnrollment.Type)["declarations"][number]> = [
    {
      key: "principal",
      kind: "serviceaccount",
      name: "controller",
      namespace: "abra-client",
    },
    {
      key: "trust-role",
      kind: "clusterrole",
      name: "abra-read-trust",
    },
    {
      key: "trust-binding",
      kind: "clusterrolebinding",
      name: "abra-read-trust",
    },
    {
      key: "controller-namespace",
      kind: "namespace",
      name: "abra-client",
    },
    {
      key: "controller-role",
      kind: "role",
      name: "controller-route",
      namespace: "abra-client",
    },
    {
      key: "controller-binding",
      kind: "rolebinding",
      name: "controller-route",
      namespace: "abra-client",
    },
    {
      key: "inventory-role",
      kind: "role",
      name: "abra-worker-inventory",
      namespace: "ate-workers",
    },
    {
      key: "inventory-binding",
      kind: "rolebinding",
      name: "abra-worker-inventory",
      namespace: "ate-workers",
    },
    {
      key: "renewal-role",
      kind: "role",
      name: "abra-ax-renewal",
      namespace: "abra-client",
    },
    {
      key: "renewal-binding",
      kind: "rolebinding",
      name: "abra-ax-renewal",
      namespace: "abra-client",
    },
    {
      key: "ax-role",
      kind: "role",
      name: "abra-ax-client",
      namespace: "ax-system",
    },
    {
      key: "ax-binding",
      kind: "rolebinding",
      name: "abra-ax-client",
      namespace: "ax-system",
    },
    {
      key: "namespace-role",
      kind: "clusterrole",
      name: "abra-ax-installation",
    },
    {
      key: "namespace-binding",
      kind: "clusterrolebinding",
      name: "abra-ax-installation",
    },
    {
      key: "observation-role",
      kind: "clusterrole",
      name: "abra-ax-observations",
    },
    {
      key: "observation-binding",
      kind: "clusterrolebinding",
      name: "abra-ax-observations",
    },
    {
      key: "isolation",
      kind: "networkpolicy",
      name: "ax-server",
      namespace: "ax-system",
    },
    {
      key: "credential-policy",
      kind: "configmap",
      name: "k8s-credential-provider-namespace-policy",
      namespace: "ate-system",
    },
    {
      key: "credential-provider",
      kind: "deployment",
      name: "k8s-credential-provider",
      namespace: "ate-system",
    },
    {
      key: "native-ingress",
      kind: "deployment",
      name: "atenet-router",
      namespace: "ate-system",
    },
    {
      key: "release-server",
      kind: "deployment",
      name: "ax-server",
      namespace: "ax-system",
    },
    {
      key: "release-api",
      kind: "deployment",
      name: "ate-api-server",
      namespace: "ate-system",
    },
    {
      key: "release-platform",
      kind: "namespace",
      name: "ate-system",
    },
    {
      key: "native-pool",
      kind: "workerpool",
      name: "ax-workers",
      namespace: "ate-workers",
    },
    {
      key: "trust",
      kind: "deployment",
      name: "atenet-egress",
      namespace: "ate-system",
    },
    {
      key: "viewer",
      kind: "access-policy",
      name: "default",
    },
    {
      key: "profile",
      kind: "actor-template",
      name: plan.profile.metadata!.name,
    },
    {
      key: "endpoint-service",
      kind: "service",
      name: "controller-endpoint",
      namespace: "abra-client",
    },
    {
      key: "endpoint-deployment",
      kind: "deployment",
      name: "controller-endpoint",
      namespace: "abra-client",
    },
    {
      key: "endpoint-code",
      kind: "configmap",
      name: "controller-endpoint-code",
      namespace: "abra-client",
    },
  ];
  if (plan.model_access === "subscription")
    declarations.push(
      { key: "model-service", kind: "service", name: "litellm", namespace: "abra-model" },
      { key: "model-image", kind: "deployment", name: "litellm", namespace: "abra-model" },
      { key: "model-network", kind: "networkpolicy", name: "litellm", namespace: "abra-model" },
      {
        key: "model-persistence",
        kind: "persistentvolumeclaim",
        name: "chatgpt-login",
        namespace: "abra-model",
      },
    );
  for (const [index, name] of (plan.trust_configmaps ?? []).entries())
    declarations.push({ key: "trust-" + index, kind: "configmap", name, namespace: "ate-system" });
  const intended = plan.declarations ?? declarations;
  if (plan.declarations && canonicalJSON(intended) !== canonicalJSON(declarations))
    throw Error("Access declarations differ from the supported enrollment recipe");
  Schema.decodeSync(AxEnrollment.fields.declarations)(intended);
  return intended;
}
