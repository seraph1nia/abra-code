import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID, createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { Ax } from "../../src/sandbox/ax.ts";
import { qualifyAx } from "../../src/operator/ax/ax-qualification.ts";
import { nativeEnvironment } from "../helpers/native-environment.ts";
const run = promisify(execFile);
test.skipIf(!process.env.ABRACODE_ACCEPTANCE_RUN || !process.env.ABRA_AX_ENROLLMENT_PLAN)(
  "native recovery preserves an independent Studio credential Task and refuses stale qualification",
  { timeout: 600000 },
  async (t) => {
    const e = nativeEnvironment(),
      tasks = new Ax(e),
      name = "studio-sentinel-" + randomUUID().slice(0, 8);
    const root = await mkdtemp(join(tmpdir(), "abra-local-proof-"));
    const config = process.env.ABRA_AX_ADMIN_KUBECONFIG!,
      bin = process.env.ABRA_AX_BIN!;
    const k = async (...args: string[]) =>
      (
        await run("kubectl", ["--kubeconfig", config, ...args], {
          timeout: 180000,
          maxBuffer: 4 * 1024 * 1024,
        })
      ).stdout;
    const ax = async (...args: string[]) =>
      (
        await run(bin, args, {
          env: { ...process.env, KUBECONFIG: config },
          timeout: 300000,
          maxBuffer: 4 * 1024 * 1024,
        })
      ).stdout;
    const apply = join(root, "independent.json");
    await writeFile(
      apply,
      JSON.stringify({
        apiVersion: "ax.io/v1alpha1",
        kind: "Task",
        metadata: { name, atespace: e.atespace, labels: { "abra-test": "independent-studio" } },
        spec: {
          workspace: { name: e.workspace },
          gateway: { name: e.gateway },
          debug: true,
          commands: [
            "node",
            "-e",
            "console.log('independent Studio sentinel');setInterval(()=>{},1000)",
          ],
        },
      }),
    );
    t.onTestFinished(async () => {
      try {
        await ax("delete", "task", name);
      } finally {
        tasks.close();
        await rm(root, { recursive: true, force: true });
      }
    }, 180000);
    await ax("apply", "-f", apply);
    const info = async () => {
      const task = await tasks.access.axApi(e).client.getTask({ atespace: e.atespace, name });
      assert.ok(task.metadata && task.status);
      return { metadata: task.metadata, status: task.status };
    };
    await tasks.access.axReady(e);
    const before = await info();
    const model = () =>
      ax(
        "ssh",
        name,
        "--",
        "node",
        "-e",
        "fetch('https://litellm.abra-model.svc.cluster.local/v1/models',{headers:{authorization:'Bearer ax-placeholder'}}).then(r=>{console.log(r.status);if(r.status!==200)process.exit(1)})",
      );
    await ax("resume", "task", name);
    assert.match(await model(), /200/);
    const keyHash = async () =>
      createHash("sha256")
        .update(
          await k("-n", "ax-system", "get", "secret/abra-chatgpt", "-o", "jsonpath={.data.key}"),
        )
        .digest("hex");
    const key = await keyHash();
    const enroll = () =>
      run(
        "pnpm",
        ["ax:enroll", process.env.ABRA_AX_ENROLLMENT_PLAN!, "--state", e.state_directory],
        { timeout: 180000 },
      );
    await enroll();
    assert.match(await model(), /200/);
    assert.equal(await keyHash(), key);
    const shared = await tasks.inspectResources(),
      receipt = join(e.state_directory, "ax/native", shared.workspace.metadata.uid + ".json");
    const bytes = await readFile(receipt);
    const providers = JSON.parse(await readFile(join(e.state_directory, "providers.json"), "utf8"));
    await assert.rejects(
      qualifyAx(
        e,
        {
          providers,
          preparation_marker: "/opt/abra-workspace-prepared",
          requests: [
            { url: "https://litellm.abra-model.svc.cluster.local/not-an-api", status: 200 },
          ],
        },
        root,
        new AbortController().signal,
      ),
      /did not pass/,
    );
    assert.deepEqual(await readFile(receipt), bytes);
    assert.equal(await keyHash(), key);
    const aborted = new AbortController();
    aborted.abort();
    await assert.rejects(
      qualifyAx(
        e,
        {
          providers,
          preparation_marker: "/opt/abra-workspace-prepared",
          requests: [
            { url: "https://litellm.abra-model.svc.cluster.local/v1/models", status: 200 },
          ],
        },
        root,
        aborted.signal,
      ),
    );
    assert.deepEqual(await readFile(receipt), bytes);
    await ax("suspend", "task", name);
    await k(
      "annotate",
      "namespace",
      "ate-system",
      "ax.io/substrate-version=forced-unhealthy-probe",
      "--overwrite",
    );
    const local = JSON.parse(
      await readFile(join(e.state_directory, "client/local-installation.json"), "utf8"),
    );
    await ax("local", "start", "--name", local.cluster);
    const drift = await tasks.qualification().then(
      () => false,
      () => true,
    );
    assert.deepEqual(await readFile(receipt), bytes);
    if (drift) {
      await assert.rejects(
        qualifyAx(
          e,
          {
            providers,
            preparation_marker: "/opt/abra-workspace-prepared",
            requests: [
              { url: "https://litellm.abra-model.svc.cluster.local/v1/models", status: 200 },
            ],
          },
          root,
          new AbortController().signal,
        ),
        /AX_ISOLATION_REQUIRED/,
      );
      assert.deepEqual(await readFile(receipt), bytes);
    }
    await enroll();
    await run(
      "pnpm",
      [
        "ax:gateway",
        "trust",
        "--kubeconfig",
        config,
        "--context",
        local.context,
        "--state",
        process.env.ABRA_AX_GATEWAY_STATE!,
      ],
      { timeout: 180000 },
    );
    await qualifyAx(
      e,
      {
        providers,
        preparation_marker: "/opt/abra-workspace-prepared",
        requests: [{ url: "https://litellm.abra-model.svc.cluster.local/v1/models", status: 200 }],
      },
      root,
      new AbortController().signal,
    );
    const after = await info();
    assert.equal(after.metadata.uid, before.metadata.uid);
    assert.equal(after.status.actorUid, before.status.actorUid);
    await ax("resume", "task", name);
    assert.match(await model(), /200/);
    assert.equal(await keyHash(), key);
    const evidence = process.env.ABRACODE_TEST_EVIDENCE_DIR;
    if (evidence) {
      await mkdir(evidence, { recursive: true });
      await writeFile(
        join(evidence, "native-recovery.json"),
        JSON.stringify(
          {
            independent_task: name,
            task_uid: before.metadata.uid,
            actor_uid: before.status.actorUid,
            credential_preserved: true,
            failed_probes_preserved_receipt: true,
            forced_native_reconciliation: true,
            stale_qualification_refused: drift,
            native_inputs_preserved: !drift,
            explicit_reenrollment_requalification: true,
          },
          null,
          2,
        ) + "\n",
      );
    }
  },
);
