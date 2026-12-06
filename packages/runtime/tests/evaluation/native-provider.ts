import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Schema } from "effect";
import { migrationSources, incompatibleSdkSource } from "./sources.ts";

/** Operator fixture for a task-owned installation. No subscription or model key. */
export async function prepareNativeProvider(
  root: string,
  kubectl: (args: string[]) => Promise<string>,
  command: (args: string[]) => Promise<string>,
  options: { missionFixture?: boolean } = {},
) {
  const namespace = "abra-mission-fixture";
  const host = `provider.${namespace}.svc.cluster.local`;
  const apply = async (value: object, name: string) => {
    const path = join(root, name + ".json");
    await writeFile(path, JSON.stringify(value), { mode: 0o600, flag: "wx" });
    await kubectl(["create", "-f", path]);
  };
  await kubectl(["create", "namespace", namespace]);
  await command([
    "openssl",
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    join(root, "fixture.key"),
    "-out",
    join(root, "fixture.crt"),
    "-subj",
    "/CN=" + host,
    "-addext",
    "subjectAltName=DNS:" + host,
    "-addext",
    "basicConstraints=critical,CA:TRUE",
    "-days",
    "2",
  ]);
  await kubectl([
    "-n",
    namespace,
    "create",
    "secret",
    "tls",
    "origin-tls",
    "--cert=" + join(root, "fixture.crt"),
    "--key=" + join(root, "fixture.key"),
  ]);
  const provider = join(root, "provider.mjs");
  await writeFile(
    provider,
    options.missionFixture
      ? await readFile(new URL("./mission-provider.mjs", import.meta.url), "utf8")
      : [
          "import {createServer} from 'node:https';",
          "import {readFileSync} from 'node:fs';",
          "createServer({key:readFileSync('/tls/tls.key'),cert:readFileSync('/tls/tls.crt')},async(req,res)=>{",
          "if(req.method==='GET'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({fixture:true}));return;}",
          "res.writeHead(403,{'content-type':'application/json'});res.end(JSON.stringify({error:{message:'No model admissions in command-only qualification'}}));",
          "}).listen(8443,'0.0.0.0');",
          "",
        ].join("\n"),
    { mode: 0o600, flag: "wx" },
  );
  const sources = join(root, "sources.json");
  await writeFile(sources, JSON.stringify({ ...migrationSources, Sbad: incompatibleSdkSource }), {
    mode: 0o600,
    flag: "wx",
  });
  await kubectl([
    "-n",
    namespace,
    "create",
    "configmap",
    "provider",
    "--from-file=provider.mjs=" + provider,
    "--from-file=sources.json=" + sources,
  ]);
  await apply(
    {
      apiVersion: "v1",
      kind: "List",
      items: [
        {
          apiVersion: "v1",
          kind: "Pod",
          metadata: { name: "provider", namespace, labels: { app: "provider" } },
          spec: {
            automountServiceAccountToken: false,
            containers: [
              {
                name: "provider",
                image:
                  "node:26.13.0-bookworm-slim@sha256:add5c17c14752c54d2f3d519ec46a3815684d41c33f198bcb09fb998f7dcbf68",
                command: ["node", "/fixture/provider.mjs"],
                volumeMounts: [
                  { name: "script", mountPath: "/fixture", readOnly: true },
                  { name: "tls", mountPath: "/tls", readOnly: true },
                ],
              },
            ],
            volumes: [
              { name: "script", configMap: { name: "provider" } },
              { name: "tls", secret: { secretName: "origin-tls" } },
            ],
          },
        },
        {
          apiVersion: "v1",
          kind: "Service",
          metadata: { name: "provider", namespace },
          spec: { selector: { app: "provider" }, ports: [{ port: 443, targetPort: 8443 }] },
        },
      ],
    },
    "fixture-provider",
  );
  await kubectl([
    "-n",
    namespace,
    "wait",
    "--for=condition=Ready",
    "pod/provider",
    "--timeout=120s",
  ]);
  // The supported native egress trust mount; only a public, disposable CA is added.
  await apply(
    {
      apiVersion: "v1",
      kind: "ConfigMap",
      metadata: { name: "abra-model-origin", namespace: "ate-system" },
      data: { "ca.pem": await readFile(join(root, "fixture.crt"), "utf8") },
    },
    "fixture-origin",
  );
  const deployment = Schema.decodeUnknownSync(
    Schema.Struct({
      spec: Schema.Struct({
        template: Schema.Struct({
          spec: Schema.Struct({
            containers: Schema.Array(Schema.Struct({ name: Schema.String, image: Schema.String })),
          }),
        }),
      }),
    }),
  )(
    JSON.parse(
      await kubectl(["-n", "ate-system", "get", "deployment/atenet-egress", "-o", "json"]),
    ),
  );
  const image = deployment.spec.template.spec.containers.find(
    (c: { name: string }) => c.name === "envoy",
  )?.image;
  if (!image) throw Error("Native egress container unavailable");
  const patch = {
    spec: {
      template: {
        spec: {
          initContainers: [
            {
              name: "abra-fixture-roots",
              image,
              command: [
                "sh",
                "-ec",
                "cat /etc/ssl/certs/ca-certificates.crt /origin/ca.pem > /roots/ca-certificates.crt",
              ],
              volumeMounts: [
                { name: "abra-fixture-origin", mountPath: "/origin", readOnly: true },
                { name: "abra-fixture-roots", mountPath: "/roots" },
              ],
            },
          ],
          containers: [
            {
              name: "envoy",
              volumeMounts: [
                {
                  name: "abra-fixture-roots",
                  mountPath: "/etc/ssl/certs/ca-certificates.crt",
                  subPath: "ca-certificates.crt",
                  readOnly: true,
                },
              ],
            },
          ],
          volumes: [
            { name: "abra-fixture-origin", configMap: { name: "abra-model-origin" } },
            { name: "abra-fixture-roots", emptyDir: {} },
          ],
        },
      },
    },
  };
  await kubectl([
    "-n",
    "ate-system",
    "patch",
    "deployment/atenet-egress",
    "--type=strategic",
    "--patch",
    JSON.stringify(patch),
  ]);
  await kubectl([
    "-n",
    "ate-system",
    "rollout",
    "status",
    "deployment/atenet-egress",
    "--timeout=120s",
  ]);
  const providers = {
    fixture: {
      package: "@opencode/ai/providers/openai-compatible",
      settings: { baseURL: `https://${host}/v1`, apiKey: "ax-placeholder" },
      models: { native: { capabilities: { tools: true } } },
    },
  };
  return {
    providers,
    gateway: {
      apiVersion: "ax.io/v1alpha1",
      kind: "Gateway",
      metadata: { name: "mission-fixture", atespace: "default" },
      spec: { egress: [{ https: { hostnames: [host] } }] },
    },
    probes: {
      providers,
      preparation_marker: "/opt/abra-workspace-prepared",
      requests: [{ url: `https://${host}/health`, status: 200 }],
    },
  };
}
