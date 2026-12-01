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
import { qualifyAx } from "../../src/sandbox/ax-qualification.ts";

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
        await run(
          "kubectl",
          ["--kubeconfig", join(process.env.ABRA_SANDBOX_STATE!, "admin/kubeconfig"), ...args],
          {
            timeout: 120000,
          },
        )
      ).stdout;
    const ax = async (...args: string[]) => {
      assert.equal(environment.mode, "ax");
      if (environment.mode !== "ax") throw Error("AX fixture required");
      return (
        await run(
          join(process.env.ABRA_SANDBOX_STATE!, "bin/ax"),
          ["--server", `127.0.0.1:${environment.ax_port}`, "-a", environment.atespace, ...args],
          { timeout: 120000 },
        )
      ).stdout;
    };
    const receipts = await readdir(join(state, "ax/native"));
    assert.equal(receipts.length, 1, "This fixture owns one qualified Workspace");
    const providerPath = join(state, "ax/native", receipts[0]);
    const original = await readFile(providerPath);
    const controllers: object[] = [];
    let taskExists = false;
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
        if (environment.mode === "ax") await ax("delete", "gateway", namespace);
        await kubectl("delete", "namespace", namespace, "--ignore-not-found", "--wait=false");
        await rm(root, { recursive: true, force: true });
      }
    }, 120000);
    await kubectl("create", "namespace", namespace);
    const credential = await continuityOrigin(root, state, namespace, host, kubectl, cleanup);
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
                    {
                      name: "AX_PROBE_TOKEN",
                      valueFrom: { secretKeyRef: { name: credential, key: "key" } },
                    },
                  ],
                  volumeMounts: [
                    { name: "fixture", mountPath: "/fixture", readOnly: true },
                    { name: "tls", mountPath: "/tls", readOnly: true },
                  ],
                },
              ],
              volumes: [
                { name: "fixture", configMap: { name: "fixture" } },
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
                { port: 80, targetPort: 8080 },
                { port: 443, targetPort: 8443 },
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
                      credentialUri: `ate-secret://k8s.io/default/abra-client/${credential}/key`,
                    },
                  ],
                },
              },
            },
          ],
        },
      }),
    );
    await ax("apply", "-f", gateway);
    const intended = { ...environment, gateway: namespace };
    await qualifyAx(
      intended,
      {
        providers: {
          fixture: {
            package: "@opencode/ai/providers/openai-compatible",
            settings: { baseURL: `https://${host}/v1`, apiKey: "ax-placeholder" },
            models: { continuity: { capabilities: { tools: true } } },
          },
        },
        preparation_marker: "/opt/abra-workspace-prepared",
        requests: [{ url: `https://${host}/health`, status: 200 }],
      },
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
