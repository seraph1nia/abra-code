import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { randomUUID, X509Certificate } from "node:crypto";
import { join } from "node:path";
import {
  atomicPrivate,
  privateCommand,
  privateJson,
  readPrivateJson,
} from "../../sandbox/credential-material.ts";
import { nativeObject } from "./operator-native.ts";
import { applicationOwner } from "./enrollment-resources.ts";
import type { AxEnrollmentPlan } from "./ax-enrollment-contract.ts";
import { Schema } from "effect";
import { ClusterEndpoints } from "@abracode/contracts/config/cluster-endpoints";

export async function endpointMaterial(state: string) {
  const target = state + ".endpoint-authority";
  const previous = target + ".previous";
  try {
    await readFile(join(target, "ca.pem"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    try {
      await rename(previous, target);
    } catch (missing) {
      if ((missing as NodeJS.ErrnoException).code !== "ENOENT") throw missing;
    }
  }
  let existing = false;
  try {
    await readFile(join(target, "ca.pem"));
    existing = true;
    const certificates = await Promise.all(
      ["client.pem", "server.crt"].map((name) => readFile(join(target, name))),
    );
    if (
      certificates.every(
        (pem) => Date.parse(new X509Certificate(pem).validTo) > Date.now() + 7 * 86400000,
      )
    )
      return target;
  } catch (error) {
    if (existing || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const temporary = target + "." + randomUUID();
  await mkdir(temporary, { mode: 0o700 });
  try {
    const file = (name: string) => join(temporary, name);
    if (existing) {
      await atomicPrivate(file("ca.pem"), await readFile(join(target, "ca.pem")));
      await atomicPrivate(file("ca.key"), await readFile(join(target, "ca.key")));
    } else {
      await privateCommand([
        "openssl",
        "req",
        "-x509",
        "-newkey",
        "ec",
        "-pkeyopt",
        "ec_paramgen_curve:prime256v1",
        "-nodes",
        "-days",
        "3650",
        "-subj",
        "/CN=Abra AX endpoint authority",
        "-keyout",
        file("ca.key"),
        "-out",
        file("ca.pem"),
      ]);
    }
    for (const [name, usage] of [
      ["server", "serverAuth"],
      ["client", "clientAuth"],
    ]) {
      await privateCommand([
        "openssl",
        "req",
        "-newkey",
        "ec",
        "-pkeyopt",
        "ec_paramgen_curve:prime256v1",
        "-nodes",
        "-subj",
        "/CN=" + name,
        "-keyout",
        file(name + ".key"),
        "-out",
        file(name + ".csr"),
      ]);
      await atomicPrivate(
        file(name + ".ext"),
        "extendedKeyUsage=" +
          usage +
          "\nbasicConstraints=critical,CA:FALSE\n" +
          (name === "server" ? "subjectAltName=DNS:ax.abra.internal\n" : ""),
      );
      await privateCommand([
        "openssl",
        "x509",
        "-req",
        "-in",
        file(name + ".csr"),
        "-CA",
        file("ca.pem"),
        "-CAkey",
        file("ca.key"),
        "-CAcreateserial",
        "-days",
        "365",
        "-extfile",
        file(name + ".ext"),
        "-out",
        file(name + ".crt"),
      ]);
    }
    await atomicPrivate(
      file("client.pem"),
      Buffer.concat([await readFile(file("client.crt")), await readFile(file("client.key"))]),
    );
    if (existing) {
      await rm(previous, { recursive: true, force: true });
      await rename(target, previous);
    }
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true, recursive: true });
  }
  return target;
}

export async function endpointResources(plan: AxEnrollmentPlan, state: string) {
  const tls = await endpointMaterial(state);
  const namespace = "abra-client";
  const object = (kind: string, name: string, body: object) =>
    nativeObject({
      apiVersion: kind === "Deployment" ? "apps/v1" : "v1",
      kind,
      metadata: { name, namespace, labels: { [applicationOwner]: plan.owner } },
      ...body,
    });
  const script = await readFile(
    new URL("../../../../../scripts/sandbox/endpoint-server.mjs", import.meta.url),
    "utf8",
  );
  const ports = plan.endpoint_ports;
  return [
    object("Secret", "controller-endpoint-tls", {
      type: "Opaque",
      data: {
        "server.key": (await readFile(join(tls, "server.key"))).toString("base64"),
        "server.crt": (await readFile(join(tls, "server.crt"))).toString("base64"),
        "ca.pem": (await readFile(join(tls, "ca.pem"))).toString("base64"),
      },
    }),
    object("ConfigMap", "controller-endpoint-code", { data: { "server.mjs": script } }),
    object("Deployment", "controller-endpoint", {
      spec: {
        replicas: 1,
        selector: { matchLabels: { app: "abra-controller-endpoint" } },
        template: {
          metadata: { labels: { app: "abra-controller-endpoint" } },
          spec: {
            serviceAccountName: "controller",
            automountServiceAccountToken: false,
            containers: [
              {
                name: "endpoint",
                image:
                  "node:26.13.0-bookworm-slim@sha256:add5c17c14752c54d2f3d519ec46a3815684d41c33f198bcb09fb998f7dcbf68",
                command: ["node", "/code/server.mjs"],
                securityContext: {
                  runAsNonRoot: true,
                  runAsUser: 1000,
                  allowPrivilegeEscalation: false,
                  readOnlyRootFilesystem: true,
                  capabilities: { drop: ["ALL"] },
                },
                volumeMounts: [
                  { name: "tls", mountPath: "/tls", readOnly: true },
                  { name: "code", mountPath: "/code", readOnly: true },
                ],
              },
            ],
            volumes: [
              { name: "tls", secret: { secretName: "controller-endpoint-tls" } },
              { name: "code", configMap: { name: "controller-endpoint-code" } },
            ],
          },
        },
      },
    }),
    object("Service", "controller-endpoint", {
      spec: {
        type: "NodePort",
        selector: { app: "abra-controller-endpoint" },
        ports: [
          { name: "ax", port: 8446, targetPort: 8446, nodePort: ports.ax },
          { name: "api", port: 8443, targetPort: 8443, nodePort: ports.api },
          { name: "router", port: 8444, targetPort: 8444, nodePort: ports.router },
        ],
      },
    }),
  ];
}

export async function publishEndpointConfiguration(
  state: string,
  plan: AxEnrollmentPlan,
  host: string,
  installation: string,
  publish = true,
) {
  const path = join(state, "client/endpoints.json");
  const endpoints = Schema.decodeSync(ClusterEndpoints)({
    version: 1,
    ax: { url: "https://" + host + ":" + plan.endpoint_ports.ax, servername: "ax.abra.internal" },
    api: {
      url: "https://" + host + ":" + plan.endpoint_ports.api,
      servername: "api.ate-system.svc",
    },
    router: {
      url: "https://" + host + ":" + plan.endpoint_ports.router,
      servername: "atenet-router.ate-system.svc",
    },
  });
  const retained = await readPrivateJson(path);
  if (retained && JSON.stringify(retained) !== JSON.stringify({ installation, endpoints }))
    throw Error(
      "Endpoint configuration changed; preserve its enrollment and reconcile installation identity.",
    );
  if (!publish) return endpoints;
  const tls = await endpointMaterial(state);
  await atomicPrivate(join(state, "client/ax-client.pem"), await readFile(join(tls, "client.pem")));
  await atomicPrivate(join(state, "client/ax-ca.pem"), await readFile(join(tls, "ca.pem")));
  await privateJson(path, { installation, endpoints });
  return endpoints;
}
