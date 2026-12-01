import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Schema } from "effect";
import { axRelease } from "./ax-contract.ts";
import type { AxEnvironment } from "../config/contracts.ts";
import { CrewError } from "../errors.ts";
import { sha256Json } from "../digest.ts";

export const axObservationKeys = [
  "principal",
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
  const {
    metadata: _metadata,
    status: _status,
    apiVersion: _version,
    kind: _kind,
    ...content
  } = value;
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
  } catch {
    throw new CrewError(
      "AX_INPUTS_UNVERIFIED",
      "AX enrollment or a named profile/access/trust declaration is missing, denied or inconsistent. Inspect client/ax-enrollment.json and its scoped read permissions; no authority was granted.",
    );
  }
}
