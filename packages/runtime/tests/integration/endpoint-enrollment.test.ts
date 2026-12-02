import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { X509Certificate } from "node:crypto";
import { test, vi } from "vite-plus/test";
import {
  endpointMaterial,
  endpointResources,
  publishEndpointConfiguration,
} from "../../src/operator/ax/enrollment-endpoints.ts";
import { parseAxEnrollmentPlan } from "../../src/operator/ax/ax-enrollment-contract.ts";
import { enrollmentPlan } from "../helpers/enrollment-fixture.ts";
import { enrollmentContent } from "../../src/operator/ax/enrollment-operation.ts";
import { nativeObject } from "../../src/operator/ax/operator-native.ts";

test("enrollment reconciles independently allocated Service IPs while retaining routing constraints", () => {
  const service = (ip: string, nodePort = 30446) =>
    nativeObject({
      apiVersion: "v1",
      kind: "Service",
      metadata: { name: "controller-endpoint", namespace: "abra-client" },
      spec: {
        type: "NodePort",
        clusterIP: ip,
        clusterIPs: [ip],
        selector: { app: "abra-controller-endpoint" },
        ports: [{ port: 8446, targetPort: 8446, nodePort }],
      },
    });
  assert.equal(enrollmentContent(service("10.96.0.10")), enrollmentContent(service("10.96.0.11")));
  assert.notEqual(
    enrollmentContent(service("10.96.0.10")),
    enrollmentContent(service("10.96.0.11", 30447)),
  );
});

test("endpoint renewal keeps its authority outside routine state and retains enrolled identity", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "abra-endpoint-enrollment-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const state = join(root, "controller");
  const directory = await endpointMaterial(state);
  assert.equal(directory, state + ".endpoint-authority");
  assert.equal((await stat(directory)).mode & 0o077, 0);
  const oldClient = await readFile(join(directory, "client.pem"));
  const oldCa = await readFile(join(directory, "ca.pem"));
  const clock = vi
    .spyOn(Date, "now")
    .mockReturnValue(Date.parse(new X509Certificate(oldClient).validTo) - 6 * 86400000);
  try {
    await endpointMaterial(state);
  } finally {
    clock.mockRestore();
  }
  assert.notDeepEqual(await readFile(join(directory, "client.pem")), oldClient);
  assert.deepEqual(await readFile(join(directory, "ca.pem")), oldCa);
  const plan = parseAxEnrollmentPlan(await enrollmentPlan());
  for (const resource of await endpointResources(plan, state))
    assert.equal(resource.metadata.labels?.["abra.code/owner"], plan.owner);
  const endpoints = await publishEndpointConfiguration(state, plan, "127.0.0.1", "installation");
  assert.deepEqual(await readFile(join(state, "client/ax-ca.pem")), oldCa);
  assert.equal(endpoints.ax.servername, "ax.abra.internal");
  await assert.rejects(
    publishEndpointConfiguration(state, plan, "127.0.0.1", "replacement"),
    /identity/,
  );
});
