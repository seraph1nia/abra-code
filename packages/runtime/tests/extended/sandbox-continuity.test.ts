import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "vite-plus/test";
import { nativeEnvironment } from "../helpers/native-environment.ts";

import { continuityOrigin } from "../helpers/continuity-origin.ts";
import { qualifyAx } from "../../src/operator/ax/ax-qualification.ts";

const run = promisify(execFile);
test.skipIf(!process.env.ABRACODE_ACCEPTANCE_RUN)(
  "lost prompt reply and controlled tool survive pause and fresh controllers on the captured backend",
  { timeout: 600000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "abra-continuity-"));
    const environment = nativeEnvironment();
    const state = environment.state_directory;
    const namespace = "abra-cont-" + randomUUID().slice(0, 8);
    const host = `provider.${namespace}.svc.cluster.local`;
    const kubectl = async (...args: string[]) =>
      (
        await run("kubectl", ["--kubeconfig", process.env.ABRA_AX_ADMIN_KUBECONFIG!, ...args], {
          timeout: 120000,
        })
      ).stdout;
    const ax = async (...args: string[]) => {
      assert.equal(environment.mode, "ax");
      if (environment.mode !== "ax") throw Error("AX fixture required");
      return (
        await run(process.env.ABRA_AX_BIN!, ["-a", environment.atespace, ...args], {
          timeout: 120000,
          env: { ...process.env, KUBECONFIG: process.env.ABRA_AX_ADMIN_KUBECONFIG! },
        })
      ).stdout;
    };
    const receipts = await readdir(join(state, "ax/native"));
    assert.equal(receipts.length, 1, "This fixture owns one qualified Workspace");
    const providerPath = join(state, "ax/native", receipts[0]);
    const original = await readFile(providerPath);
    const controllers: object[] = [];
    let taskExists = false;
    let maintenance = false;
    let gatewayCreated = false;
    const cleanup: (() => Promise<void>)[] = [];
    const env = { ...process.env };
    const phase = async (value: string) => {
      const { stdout } = await run(
        "pnpm",
        ["exec", "tsx", "packages/runtime/tests/helpers/native-continuity.ts", root, value],
        { env, timeout: 120000, maxBuffer: 4 * 1024 * 1024 },
      );
      const proof = JSON.parse(stdout.trim().split("\n").at(-1)!);
      controllers.push(proof);
      return proof;
    };
    t.onTestFinished(async () => {
      try {
        if (taskExists) await phase("retire");
      } finally {
        for (const action of cleanup.reverse()) await action();
        await writeFile(providerPath, original, { mode: 0o600 });
        if (maintenance) {
          await kubectl("-n", "abra-model", "scale", "deployment/litellm", "--replicas=1");
          await kubectl(
            "-n",
            "abra-model",
            "rollout",
            "status",
            "deployment/litellm",
            "--timeout=180s",
          );
          await run("pnpm", ["ax:enroll", process.env.ABRA_AX_ENROLLMENT_PLAN!, "--state", state], {
            timeout: 180000,
          });
          await qualifyAx(
            environment,
            {
              providers: JSON.parse(await readFile(join(state, "providers.json"), "utf8")),
              preparation_marker: "/opt/abra-workspace-prepared",
              requests: [
                { url: "https://litellm.abra-model.svc.cluster.local/v1/models", status: 200 },
              ],
            },
            join(process.env.ABRACODE_TEST_EVIDENCE_DIR ?? root, "post-maintenance"),
            new AbortController().signal,
          );
        }
        if (gatewayCreated) await ax("delete", "gateway", namespace);
        await kubectl("delete", "namespace", namespace, "--ignore-not-found", "--wait=false");
        await rm(root, { recursive: true, force: true });
      }
    }, 240000);
    await kubectl("create", "namespace", namespace);
    const origin = await continuityOrigin(root, state, namespace, host, kubectl, cleanup);
    const credential = origin.credential;
    await kubectl(
      "-n",
      namespace,
      "create",
      "configmap",
      "fixture",
      "--from-file=provider.mjs=scripts/sandbox/proof/continuity-provider.mjs",
    );
    const manifest = join(root, "provider.json");
    await writeFile(
      manifest,
      JSON.stringify({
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
                  env: [
                    { name: "FIXTURE_HOST", value: "http://" + host },
                    { name: "FIXTURE_STATE", value: "/data/state.json" },
                    {
                      name: "AX_PROBE_TOKEN",
                      valueFrom: { secretKeyRef: { name: credential, key: "key" } },
                    },
                  ],
                  volumeMounts: [
                    { name: "fixture", mountPath: "/fixture", readOnly: true },
                    { name: "state", mountPath: "/data" },
                    { name: "tls", mountPath: "/tls", readOnly: true },
                  ],
                },
              ],
              volumes: [
                { name: "fixture", configMap: { name: "fixture" } },
                { name: "state", emptyDir: {} },
                { name: "tls", secret: { secretName: "origin-tls" } },
              ],
            },
          },
          {
            apiVersion: "v1",
            kind: "Service",
            metadata: { name: "provider", namespace },
            spec: {
              selector: { app: "provider" },
              ports: [
                { name: "witness", port: 80, targetPort: 8080 },
                { name: "https", port: 443, targetPort: 8443 },
              ],
            },
          },
        ],
      }),
    );
    await kubectl("apply", "-f", manifest);
    await kubectl(
      "-n",
      namespace,
      "wait",
      "--for=condition=Ready",
      "pod/provider",
      "--timeout=90s",
    );
    const gateway = join(root, "gateway.json");
    await writeFile(
      gateway,
      JSON.stringify({
        apiVersion: "ax.io/v1alpha1",
        kind: "Gateway",
        metadata: { name: namespace, atespace: environment.atespace },
        spec: {
          egress: [
            { http: { hostnames: [host], ports: { numbers: [80] } } },
            {
              https: {
                hostnames: [host],
                effects: {
                  replaceHeaders: [
                    {
                      header: "Authorization",
                      prefix: "Bearer ",
                      credentialUri: `ate-secret://k8s.io/default/ax-system/${credential}/key`,
                    },
                  ],
                },
              },
            },
          ],
        },
      }),
    );
    gatewayCreated = true;
    await ax("apply", "-f", gateway);
    const intended = { ...environment, gateway: namespace };
    const probeOptions = {
      providers: {
        fixture: {
          package: "@opencode/ai/providers/openai-compatible",
          settings: { baseURL: `https://${host}/v1`, apiKey: "ax-placeholder" },
          models: { continuity: { capabilities: { tools: true } } },
        },
      },
      preparation_marker: "/opt/abra-workspace-prepared",
      requests: [{ url: `https://${host}/health`, status: 200 }],
    };
    await qualifyAx(
      intended,
      probeOptions,
      process.env.ABRACODE_TEST_EVIDENCE_DIR ?? root,
      new AbortController().signal,
    );
    env.ABRA_CODING_ENVIRONMENT = JSON.stringify(intended);
    const provider = async (path: string, method = "GET") =>
      JSON.parse(
        await kubectl(
          "-n",
          namespace,
          "exec",
          "provider",
          "--",
          "node",
          "-e",
          `fetch('http://127.0.0.1:8080/${path}',{method:'${method}'}).then(async r=>console.log(JSON.stringify(await r.json())))`,
        ),
      );
    const waitFor = async (
      predicate: (value: { starts: string[]; finishes: string[] }) => boolean,
    ) => {
      const deadline = Date.now() + 90000;
      while (Date.now() < deadline) {
        const value = await provider("state");
        if (predicate(value)) return value;
        await delay(500);
      }
      throw Error("Independent continuity witness did not reach the expected state");
    };
    taskExists = true; // Receipt is persisted before side effects; cleanup reads the same operation.
    await phase("prepare");
    const before = await waitFor((value) => value.starts.length === 1);
    assert.deepEqual(before.finishes, []);
    await phase("pause");
    assert.deepEqual((await provider("state")).finishes, []);
    maintenance = true;
    await kubectl("-n", "abra-model", "scale", "deployment/litellm", "--replicas=0");
    await kubectl(
      "-n",
      "abra-model",
      "wait",
      "--for=delete",
      "pod",
      "-l",
      "app=litellm",
      "--timeout=90s",
    );
    const local = JSON.parse(await readFile(join(state, "client/local-installation.json"), "utf8"));
    await run(process.env.ABRA_AX_BIN!, ["local", "stop", "--name", local.cluster], {
      env: { ...process.env, KUBECONFIG: process.env.ABRA_AX_ADMIN_KUBECONFIG! },
      timeout: 120000,
    });
    const nativeEnv = { ...process.env, KUBECONFIG: process.env.ABRA_AX_ADMIN_KUBECONFIG! };
    let explicitStartRecovery = false;
    try {
      await run(process.env.ABRA_AX_BIN!, ["local", "start", "--name", local.cluster], {
        env: nativeEnv,
        timeout: 300000,
      });
    } catch (error) {
      if (!String((error as { stderr?: string }).stderr).includes("Forbidden")) throw error;
      // Observed upstream restart race: RBAC initializes after the node starts.
      // This is an explicit fixture operator retry, never application repair.
      explicitStartRecovery = true;
      const deadline = Date.now() + 120000;
      while (true) {
        try {
          if ((await kubectl("auth", "can-i", "list", "nodes")).trim() === "yes") break;
        } catch {}
        if (Date.now() > deadline) throw error;
        await delay(1000);
      }
      await run(process.env.ABRA_AX_BIN!, ["local", "start", "--name", local.cluster], {
        env: nativeEnv,
        timeout: 300000,
      });
    }
    await kubectl("-n", "abra-model", "scale", "deployment/litellm", "--replicas=1");
    await kubectl("-n", "abra-model", "rollout", "status", "deployment/litellm", "--timeout=180s");
    // Keep the isolated maintenance window closed until native grants, origin
    // trust and the intended fixture route have been explicitly restored.
    await run("pnpm", ["ax:enroll", process.env.ABRA_AX_ENROLLMENT_PLAN!, "--state", state], {
      timeout: 180000,
    });
    await origin.restore();
    await qualifyAx(
      intended,
      probeOptions,
      join(process.env.ABRACODE_TEST_EVIDENCE_DIR ?? root, "restart-qualification"),
      new AbortController().signal,
    );
    await phase("resume");
    await kubectl(
      "-n",
      namespace,
      "exec",
      "provider",
      "--",
      "node",
      "-e",
      "fetch('http://127.0.0.1:8080/release',{method:'POST'}).then(r=>{if(r.status!==200)process.exit(1)})",
    );
    const after = await waitFor((value) => value.finishes.length === 1);
    assert.deepEqual(after.starts, before.starts);
    assert.deepEqual(after.finishes, before.starts);
    await delay(1500);
    await phase("finish");
    const receipt = JSON.parse(await readFile(join(root, "receipt.json"), "utf8"));
    assert.equal(receipt.result.content, before.starts[0] + "\n");
    assert.equal(new Set(controllers.map((c: any) => c.controller_pid)).size, controllers.length);
    await phase("retire");
    taskExists = false;
    const evidence = process.env.ABRACODE_TEST_EVIDENCE_DIR;
    if (evidence) {
      await mkdir(evidence, { recursive: true });
      await writeFile(
        join(evidence, "continuity.json"),
        JSON.stringify(
          {
            backend: environment.mode,
            receipt,
            controllers,
            before,
            after,
            original_tool_completed: true,
            native_cluster_stop_start: true,
            explicit_grant_trust_restoration_and_requalification_before_resume: true,
            explicit_start_recovery: explicitStartRecovery,
            accepted_prompts: 1,
            candidates: 1,
          },
          null,
          2,
        ) + "\n",
      );
    }
  },
);
