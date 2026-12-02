import { readFile } from "node:fs/promises";
import { parseAllDocuments } from "yaml";
import { enrollmentDeclarations, type AxEnrollmentPlan } from "./ax-enrollment-contract.ts";
import { nativeObject } from "./operator-native.ts";

export const applicationOwner = "abra.code/owner";
export const enrollmentOperationLabel = "abra.code/enrollment-operation";
export const controllerPrincipal = "system:serviceaccount:abra-client:controller";

export async function enrollmentResources(plan: AxEnrollmentPlan) {
  const subject = { kind: "ServiceAccount", name: "controller", namespace: "abra-client" };
  const role = (kind: string, name: string, namespace: string | undefined, body: object) =>
    nativeObject({
      apiVersion: "rbac.authorization.k8s.io/v1",
      kind,
      metadata: { name, ...(namespace && { namespace }) },
      ...body,
    });
  const groups = {
    service: ["", "services"],
    persistentvolumeclaim: ["", "persistentvolumeclaims"],
    serviceaccount: ["", "serviceaccounts"],
    namespace: ["", "namespaces"],
    role: ["rbac.authorization.k8s.io", "roles"],
    rolebinding: ["rbac.authorization.k8s.io", "rolebindings"],
    clusterrole: ["rbac.authorization.k8s.io", "clusterroles"],
    clusterrolebinding: ["rbac.authorization.k8s.io", "clusterrolebindings"],
    networkpolicy: ["networking.k8s.io", "networkpolicies"],
    configmap: ["", "configmaps"],
    deployment: ["apps", "deployments"],
    workerpool: ["ate.dev", "workerpools"],
  };
  const fixed: Record<string, string[]> = {
    configmap: ["abra-model-origin"],
    service: ["litellm"],
    persistentvolumeclaim: ["chatgpt-login"],
    deployment: ["litellm"],
    networkpolicy: ["litellm"],
  };
  const declarations = enrollmentDeclarations(plan);
  const rules = Object.entries(groups).flatMap(([kind, [group, plural]]) => {
    const names = [
      ...new Set([
        ...declarations.filter((d) => d.kind === kind).map((d) => d.name),
        ...(fixed[kind] ?? []),
      ]),
    ].sort();
    return names.length
      ? [{ apiGroups: [group], resources: [plural], resourceNames: names, verbs: ["get"] }]
      : [];
  });
  const roles = [
    role("Role", "abra-ax-client", "ax-system", {
      rules: [
        { apiGroups: [""], resources: ["pods", "services"], verbs: ["get", "list"] },
        { apiGroups: [""], resources: ["pods/portforward"], verbs: ["get", "create"] },
      ],
    }),
    role("ClusterRole", "abra-ax-installation", undefined, {
      rules: [
        {
          apiGroups: [""],
          resources: ["namespaces"],
          resourceNames: ["ax-system"],
          verbs: ["get"],
        },
      ],
    }),
    role("Role", "abra-ax-renewal", "abra-client", {
      rules: [
        {
          apiGroups: [""],
          resources: ["serviceaccounts/token"],
          resourceNames: ["controller"],
          verbs: ["create"],
        },
        {
          apiGroups: [""],
          resources: ["pods/exec"],
          resourceNames: ["controller-tunnel"],
          verbs: ["create"],
        },
      ],
    }),
    role("ClusterRole", "abra-ax-observations", undefined, { rules }),
    role("Role", "abra-worker-inventory", "ate-workers", {
      rules: [{ apiGroups: [""], resources: ["pods"], verbs: ["get", "list"] }],
    }),
  ];
  const bindings = roles.map((r) =>
    role(
      r.kind === "Role" ? "RoleBinding" : "ClusterRoleBinding",
      r.metadata.name,
      r.metadata.namespace,
      {
        roleRef: {
          apiGroup: "rbac.authorization.k8s.io",
          kind: r.kind,
          name: r.metadata.name,
        },
        subjects: [subject],
      },
    ),
  );
  const base = parseAllDocuments(
    await readFile(new URL("../../../../scripts/sandbox/client.yaml", import.meta.url), "utf8"),
  ).map((document) => nativeObject(document.toJSON()));
  return [...base, ...roles, ...bindings].map((r) => ({
    ...r,
    metadata: { ...r.metadata, labels: { ...r.metadata.labels, [applicationOwner]: plan.owner } },
  }));
}
