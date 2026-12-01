import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const run = promisify(execFile);
/** Only the exclusively owned acceptance cluster uses this origin/trust fixture. */
export async function continuityOrigin(
  root: string,
  state: string,
  namespace: string,
  host: string,
  k: (...args: string[]) => Promise<string>,
  cleanup: (() => Promise<void>)[],
) {
  const apply = async (value: unknown, leaf: string) => {
    const path = join(root, leaf + ".json");
    await writeFile(path, JSON.stringify(value), { mode: 0o600 });
    await k("apply", "-f", path);
  };
  await run("openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    join(root, "tls.key"),
    "-out",
    join(root, "tls.crt"),
    "-subj",
    "/CN=" + host,
    "-addext",
    "subjectAltName=DNS:" + host,
    "-addext",
    "basicConstraints=critical,CA:TRUE",
    "-days",
    "1",
  ]);
  await k(
    "-n",
    namespace,
    "create",
    "secret",
    "tls",
    "origin-tls",
    "--cert=" + join(root, "tls.crt"),
    "--key=" + join(root, "tls.key"),
  );
  const key = randomUUID();
  cleanup.push(() =>
    k("-n", "abra-client", "delete", "secret", namespace, "--ignore-not-found").then(() => {}),
  );
  for (const ns of [namespace, "abra-client"])
    await apply(
      {
        apiVersion: "v1",
        kind: "Secret",
        metadata: { name: namespace, namespace: ns },
        stringData: { key },
      },
      "key-" + ns,
    );
  const original = JSON.parse(
    await k("-n", "ate-system", "get", "deployment/atenet-egress", "-o", "json"),
  );
  const trust = namespace + "-roots";
  const enrollmentPath = join(state, "client/ax-enrollment.json");
  const enrollmentBytes = await readFile(enrollmentPath);
  cleanup.push(async () => {
    await k(
      "-n",
      "ate-system",
      "patch",
      "deployment/atenet-egress",
      "--type=json",
      "--patch",
      JSON.stringify([{ op: "replace", path: "/spec", value: original.spec }]),
    );
    await k("-n", "ate-system", "rollout", "status", "deployment/atenet-egress", "--timeout=120s");
    await k("-n", "ate-system", "delete", "configmap", trust, "--ignore-not-found");
    await writeFile(enrollmentPath, enrollmentBytes, { mode: 0o600 });
  });
  // Preserve all previously trusted origin roots in this exclusive fixture.
  const profile = JSON.parse(
    await readFile(join(process.env.ABRA_SANDBOX_STATE!, "client/provider.json"), "utf8"),
  );
  await apply(
    {
      apiVersion: "v1",
      kind: "ConfigMap",
      metadata: { name: trust, namespace: "ate-system" },
      data: {
        "ca.pem":
          (profile.tls_ca_pem ?? "") + "\n" + (await readFile(join(root, "tls.crt"), "utf8")),
      },
    },
    "trust",
  );
  const envoy = original.spec.template.spec.containers.find(
    (c: { name: string }) => c.name === "envoy",
  );
  await k(
    "-n",
    "ate-system",
    "patch",
    "deployment/atenet-egress",
    "--type=strategic",
    "--patch",
    JSON.stringify({
      spec: {
        template: {
          spec: {
            initContainers: [
              {
                name: "continuity-roots",
                image: envoy.image,
                command: [
                  "sh",
                  "-ec",
                  "cat /etc/ssl/certs/ca-certificates.crt /continuity-origin/ca.pem > /continuity-roots/ca-certificates.crt",
                ],
                volumeMounts: [
                  { name: trust, mountPath: "/continuity-origin", readOnly: true },
                  { name: "continuity-roots", mountPath: "/continuity-roots" },
                ],
              },
            ],
            containers: [
              {
                name: "envoy",
                volumeMounts: [
                  {
                    name: "continuity-roots",
                    mountPath: "/etc/ssl/certs/ca-certificates.crt",
                    subPath: "ca-certificates.crt",
                    readOnly: true,
                  },
                ],
              },
            ],
            volumes: [
              { name: trust, configMap: { name: trust } },
              { name: "continuity-roots", emptyDir: {} },
            ],
          },
        },
      },
    }),
  );
  await k("-n", "ate-system", "rollout", "status", "deployment/atenet-egress", "--timeout=120s");
  const enrollment = JSON.parse(enrollmentBytes.toString());
  enrollment.declarations.push({
    key: "continuity-trust",
    kind: "configmap",
    name: trust,
    namespace: "ate-system",
  });
  // Named routine reads for the new disposable public root; restore this policy after the fixture.
  const role = JSON.parse(await k("get", "clusterrole/abra-ax-observations", "-o", "json"));
  cleanup.push(async () => {
    await k(
      "patch",
      "clusterrole/abra-ax-observations",
      "--type=json",
      "--patch",
      JSON.stringify([{ op: "replace", path: "/rules", value: role.rules }]),
    );
  });
  const rules = structuredClone(role.rules);
  rules
    .find((r: { resources: string[] }) => r.resources.includes("configmaps"))
    .resourceNames.push(trust);
  await k(
    "patch",
    "clusterrole/abra-ax-observations",
    "--type=json",
    "--patch",
    JSON.stringify([{ op: "replace", path: "/rules", value: rules }]),
  );
  await writeFile(enrollmentPath, JSON.stringify(enrollment), { mode: 0o600 });
  return namespace;
}
