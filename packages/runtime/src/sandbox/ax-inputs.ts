import { Schema } from "effect";
import { axRelease, publicAxProviders } from "./ax-contract.ts";
import { AxEnvironment } from "../config/contracts.ts";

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
  "endpoint-service",
  "endpoint-deployment",
  "endpoint-code",
] as const;
export const AxEnrollment = Schema.Struct({
  version: Schema.Literal(2),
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
  ).check(
    Schema.isMaxLength(40),
    Schema.makeFilter(
      (declarations) =>
        (axObservationKeys.every((key) => declarations.filter((d) => d.key === key).length === 1) &&
          new Set(declarations.map((d) => d.key)).size === declarations.length) ||
        "Required declarations must appear once with unique keys",
    ),
  ),
});

export function validateAxPublicInputs(
  environment: typeof AxEnvironment.Type,
  providers: Readonly<Record<string, Schema.Json>>,
) {
  Schema.decodeSync(AxEnvironment)(environment);
  if (!publicAxProviders(providers))
    throw Error("Providers require public HTTPS origins on port 443 and placeholder credentials");
}
