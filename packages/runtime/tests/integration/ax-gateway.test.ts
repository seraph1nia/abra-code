import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi, type TestContext } from "vite-plus/test";
import { ModelGateway } from "../../src/operator/ax/model-gateway.ts";
import { nativeObject } from "../../src/operator/ax/operator-native.ts";
import { GatewayFixtureNative, gatewayDefault, gatewayKey } from "../helpers/gateway-fixture.ts";

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "abra-gateway-"));
  t.onTestFinished(() => rm(root, { force: true, recursive: true }));
  const native = new GatewayFixtureNative("/private/admin");
  const gateway = new ModelGateway(native, root);
  await gateway.initialize("chatgpt/explicit-model");
  const definitions = await gateway.definitions();
  native.objects = new Map(
    definitions.map((v) => {
      const value = gatewayDefault(v);
      return [gatewayKey(value), value];
    }),
  );
  return { root, native, gateway, definitions };
}

test("full gateway preflight refuses storage, secrets, mounts, security, service and isolation drift before mutation", async (t) => {
  const f = await fixture(t);
  const original = structuredClone(f.native.objects);
  const changes = [
    [
      "deployment/abra-model/litellm",
      (v: any) => {
        v.spec.template.spec.volumes[0] = { name: "login", emptyDir: {} };
      },
    ],
    [
      "deployment/abra-model/litellm",
      (v: any) => {
        v.spec.template.spec.containers[0].envFrom[0].secretRef.name = "foreign-credentials";
      },
    ],
    [
      "deployment/abra-model/litellm",
      (v: any) => {
        v.spec.template.spec.containers[0].volumeMounts[0].mountPath = "/wrong-login";
      },
    ],
    [
      "deployment/abra-model/litellm",
      (v: any) => {
        v.spec.template.spec.securityContext.runAsUser = 0;
      },
    ],
    [
      "deployment/abra-model/litellm",
      (v: any) => {
        v.spec.template.spec.containers.push({ name: "extra", image: "foreign" });
      },
    ],
    [
      "service/abra-model/litellm",
      (v: any) => {
        v.spec.selector.app = "foreign";
      },
    ],
    [
      "networkpolicy/abra-model/litellm",
      (v: any) => {
        v.spec.ingress[0].from[0].namespaceSelector = {};
      },
    ],
    [
      "secret/abra-model/litellm-tls",
      (v: any) => {
        v.data["tls.crt"] = Buffer.from("different certificate").toString("base64");
      },
    ],
    [
      "deployment/abra-model/litellm",
      (v: any) => {
        v.spec.strategy.type = "RollingUpdate";
      },
    ],
  ] as const;
  for (const [key, change] of changes) {
    f.native.objects = structuredClone(original);
    const altered = JSON.parse(JSON.stringify(f.native.objects.get(key)));
    change(altered);
    f.native.objects.set(key, nativeObject(altered));
    await expect(f.gateway.prepare(), key).rejects.toThrow(/configuration differs/);
    expect(f.native.writes).toEqual([]);
  }
});

test("server defaults, assigned addresses, persistent bindings and running/quiesced gateway states are reusable", async (t) => {
  const f = await fixture(t);
  for (const value of f.native.objects.values()) {
    const current = JSON.parse(JSON.stringify(value));
    if (current.kind === "Deployment") {
      current.spec.replicas = 1;
      current.spec.template.metadata.annotations = {
        "kubectl.kubernetes.io/restartedAt": "operational",
      };
    }
    if (current.kind === "Service") {
      current.spec.clusterIP = "10.0.0.1";
      current.spec.clusterIPs = ["10.0.0.1"];
    }
    if (current.kind === "PersistentVolumeClaim")
      current.spec.volumeName = "current-persistent-volume";
    current.status = { observedGeneration: 10 };
    f.native.objects.set(gatewayKey(value), nativeObject(current));
  }
  const bytes = await readFile(join(f.root, "private.json"));
  await f.gateway.prepare();
  expect(f.native.writes).toEqual([]);
  expect(await readFile(join(f.root, "private.json"))).toEqual(bytes);
  await expect(f.gateway.initialize("chatgpt/another-model")).rejects.toThrow(/another model/);
});

test("foreign gateway resources and existing key conflicts refuse without replacement", async (t) => {
  const f = await fixture(t);
  const old = f.native.objects.get("service/abra-model/litellm")!;
  f.native.objects.set(gatewayKey(old), {
    ...old,
    metadata: { ...old.metadata, labels: { "abra.code/owner": "foreign" } },
  });
  await expect(f.gateway.prepare()).rejects.toThrow(/ownership conflict/);
  expect(f.native.writes).toEqual([]);
  f.native.objects.set(gatewayKey(old), old);
  await writeFile(join(f.root, "scoped.key"), "different-local-key");
  f.native.objects.set(
    "secret/ax-system/abra-chatgpt",
    gatewayDefault(
      nativeObject({
        apiVersion: "v1",
        kind: "Secret",
        metadata: {
          name: "abra-chatgpt",
          namespace: "ax-system",
          labels: { "abra.code/owner": "abra-local", "ax.io/credential": "true" },
        },
        stringData: { key: "existing-key" },
      }),
    ),
  );
  const request = vi.spyOn(f.gateway, "request");
  await expect(f.gateway.key()).rejects.toThrow(/configuration differs/);
  expect(request).not.toHaveBeenCalled();
  expect(f.native.writes).toEqual([]);
});

test("gateway requests require trusted origin TLS and preserve streaming tool probes", async (t) => {
  const f = await fixture(t);
  const server = createServer(
    {
      cert: await readFile(join(f.root, "tls/server.crt")),
      key: await readFile(join(f.root, "tls/server.key")),
    },
    (request, response) => {
      expect(request.headers.authorization).toBe("Bearer fixture-scoped-key");
      if (request.url === "/v1/chat/completions") {
        response.writeHead(200, { "content-type": "text/event-stream" });
        response.write(
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"record_"}}]}}]}\n\n',
        );
        response.end(
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"probe"}}]}}]}\n\ndata: [DONE]\n\n',
        );
      } else {
        response.writeHead(200, { "content-type": "application/json" });
        response.end('{"data":[{"id":"abra-apply"}]}');
      }
    },
  );
  t.onTestFinished(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw Error("No HTTPS fixture port");
  vi.spyOn(f.native, "openForward").mockResolvedValue({
    port: address.port,
    close: async () => {},
  });
  await writeFile(join(f.root, "scoped.key"), "fixture-scoped-key");
  expect(await f.gateway.probe()).toMatchObject({
    streaming: true,
    tool_invocation: true,
    tls_verified: true,
    chunks: 2,
  });
  const other = await fixture(t);
  await writeFile(join(f.root, "tls/ca.pem"), await readFile(join(other.root, "tls/ca.pem")));
  await expect(f.gateway.request("/v1/models", "fixture-scoped-key")).rejects.toThrow(
    /tls_unavailable/,
  );
  expect(f.native.writes).toEqual([]);
});
