import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const run = promisify(execFile);
/** Only the exclusively owned acceptance cluster uses this origin/trust fixture. */
export async function continuityOrigin(
  root: string,
  _state: string,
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
    k("-n", "ax-system", "delete", "secret", namespace, "--ignore-not-found").then(() => {}),
  );
  for (const ns of [namespace, "ax-system"])
    await apply(
      {
        apiVersion: "v1",
        kind: "Secret",
        metadata: { name: namespace, namespace: ns, labels: { "ax.io/credential": "true" } },
        stringData: { key },
      },
      "key-" + ns,
    );
  const original = JSON.parse(
    await k("-n", "ate-system", "get", "deployment/atenet-egress", "-o", "json"),
  );
  const trust = "abra-model-origin";
  const priorTrust = JSON.parse(
    await k("-n", "ate-system", "get", "configmap", trust, "-o", "json"),
  );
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
    await k(
      "-n",
      "ate-system",
      "patch",
      "configmap",
      trust,
      "--type=merge",
      "--patch",
      JSON.stringify({ data: priorTrust.data }),
    );
    await k("-n", "ate-system", "rollout", "status", "deployment/atenet-egress", "--timeout=120s");
  });
  const restore = async () => {
    await k(
      "-n",
      "ate-system",
      "patch",
      "deployment/atenet-egress",
      "--type=json",
      "--patch",
      JSON.stringify([{ op: "replace", path: "/spec", value: original.spec }]),
    );
    await k(
      "-n",
      "ate-system",
      "patch",
      "configmap",
      trust,
      "--type=merge",
      "--patch",
      JSON.stringify({
        data: {
          "ca.pem":
            priorTrust.data["ca.pem"] + "\n" + (await readFile(join(root, "tls.crt"), "utf8")),
        },
      }),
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
  };
  await restore();
  return { credential: namespace, restore };
}
