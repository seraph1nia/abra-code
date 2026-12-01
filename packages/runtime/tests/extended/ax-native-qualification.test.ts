import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import { Effect, Schedule } from "effect";
import { test } from "vite-plus/test";
import { Agent } from "@opencode/schema/agent";
import { Provider } from "@opencode/schema/provider";
import { Model } from "@opencode/schema/model";
import * as Id from "@abracode/contracts/identities";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { actorClient } from "../../src/sandbox/actor-connection.ts";
import { SandboxAccess } from "../../src/sandbox/access.ts";
import { nativeDomain } from "../../src/opencode/native-call.ts";
import { actorLocation } from "../../src/sandbox/workspace.ts";
import { nativeEnvironment } from "../helpers/native-environment.ts";
import { CrewError } from "../../src/domain.ts";

const execute = promisify(execFile);
// OpenCode's stock CLI requires a nonempty Basic-auth value. This public
// protocol marker carries no authority: qualification must prove that the
// platform route authenticates callers and every bypass is denied.
const nativeProtocolMarker = "ax-native-platform";
test.skipIf(!process.env.ABRACODE_ACCEPTANCE_RUN || !process.env.ABRA_CODING_ENVIRONMENT)(
  "AX-native shared profiles use platform credentials and authenticated control without worker secrets",
  { timeout: 420000 },
  async (t) => {
    const e = nativeEnvironment();
    assert.equal(e.mode, "ax");
    if (e.mode !== "ax") throw Error("Disposable AX installation required");
    const root = await mkdtemp(join(tmpdir(), "abra-ax-native-"));
    const namespace = "abra-native-" + randomUUID().slice(0, 8);
    const host = `provider.${namespace}.svc.cluster.local`;
    const access = new SandboxAccess();
    const tasks: { name: string; uid: string; actor_uid: string }[] = [];
    const k = async (...args: string[]) =>
      (
        await execute(
          "kubectl",
          ["--kubeconfig", join(process.env.ABRA_SANDBOX_STATE!, "admin/kubeconfig"), ...args],
          { timeout: 120000, maxBuffer: 4 * 1024 * 1024 },
        )
      ).stdout;
    const ax = async (...args: string[]) => {
      await access.axReady(e);
      return (
        await execute(
          join(process.env.ABRA_SANDBOX_STATE!, "bin/ax"),
          ["--server", `127.0.0.1:${e.ax_port}`, "-a", e.atespace, ...args],
          { timeout: 120000 },
        )
      ).stdout;
    };
    const applyK = async (value: object, name: string) => {
      const path = join(root, name + ".json");
      await writeFile(path, JSON.stringify(value), { mode: 0o600 });
      await k("apply", "-f", path);
    };
    const applyAx = async (value: object, name: string) => {
      const path = join(root, name + ".json");
      await writeFile(path, JSON.stringify(value), { mode: 0o600 });
      await ax("apply", "-f", path);
    };
    t.onTestFinished(async () => {
      try {
        for (const task of tasks) {
          const observed = parse(await ax("get", "task", task.name));
          assert.equal(observed.metadata.uid, task.uid);
          assert.equal(observed.status.actorUid, task.actor_uid);
          await ax("suspend", "task", task.name);
          await ax("delete", "task", task.name);
        }
        await ax("delete", "gateway", namespace);
      } finally {
        access.close();
        await k("delete", "namespace", namespace, "--ignore-not-found", "--wait=false");
        await rm(root, { recursive: true, force: true });
      }
    }, 180000);
    await k("create", "namespace", namespace);
    await execute(
      "openssl",
      [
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
      ],
      { timeout: 30000 },
    );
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
    await k(
      "-n",
      namespace,
      "create",
      "configmap",
      "provider",
      "--from-file=provider.mjs=scripts/sandbox/proof/ax-native-provider.mjs",
    );
    await applyK(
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
      "provider",
    );
    await k("-n", namespace, "wait", "--for=condition=Ready", "pod/provider", "--timeout=90s");
    // Same public-root mount pattern as upstream's setup-e2e-egress-tls-kind.sh.
    // Only this disposable gateway trusts this disposable origin; TLS stays verified.
    await applyK(
      {
        apiVersion: "v1",
        kind: "ConfigMap",
        metadata: { name: "abra-native-origin", namespace: "ate-system" },
        data: { "ca.pem": await readFile(join(root, "tls.crt"), "utf8") },
      },
      "origin-ca",
    );
    const deployment = JSON.parse(
      await k("-n", "ate-system", "get", "deployment/atenet-egress", "-o", "json"),
    );
    const envoy = deployment.spec.template.spec.containers.find(
      (c: { name: string }) => c.name === "envoy",
    );
    assert.ok(envoy);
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
                  name: "abra-native-roots",
                  image: envoy.image,
                  command: [
                    "sh",
                    "-ec",
                    "cat /etc/ssl/certs/ca-certificates.crt /origin/ca.pem > /roots/ca-certificates.crt",
                  ],
                  volumeMounts: [
                    { name: "abra-native-origin", mountPath: "/origin", readOnly: true },
                    { name: "abra-native-roots", mountPath: "/roots" },
                  ],
                },
              ],
              containers: [
                {
                  name: "envoy",
                  volumeMounts: [
                    {
                      name: "abra-native-roots",
                      mountPath: "/etc/ssl/certs/ca-certificates.crt",
                      subPath: "ca-certificates.crt",
                      readOnly: true,
                    },
                  ],
                },
              ],
              volumes: [
                { name: "abra-native-origin", configMap: { name: "abra-native-origin" } },
                { name: "abra-native-roots", emptyDir: {} },
              ],
            },
          },
        },
      }),
    );
    await k("-n", "ate-system", "rollout", "status", "deployment/atenet-egress", "--timeout=120s");
    await applyK(
      {
        apiVersion: "v1",
        kind: "ConfigMap",
        metadata: { name: "k8s-credential-provider-namespace-policy", namespace: "ate-system" },
        data: {
          "namespace-policy.yaml": `policies:\n- atespace: ${e.atespace}\n  allowedNamespaces:\n  - ${namespace}\n`,
        },
      },
      "namespace-policy",
    );
    await k("-n", "ate-system", "rollout", "restart", "deployment/k8s-credential-provider");
    await k(
      "-n",
      "ate-system",
      "rollout",
      "status",
      "deployment/k8s-credential-provider",
      "--timeout=120s",
    );
    const control = async (path: string) =>
      JSON.parse(
        await k(
          "-n",
          namespace,
          "exec",
          "provider",
          "--",
          "node",
          "-e",
          `fetch('http://127.0.0.1:8082/${path}').then(async r=>console.log(JSON.stringify(await r.json())))`,
        ),
      );
    const secret = async (key: string) =>
      applyK(
        {
          apiVersion: "v1",
          kind: "Secret",
          metadata: { name: "model", namespace },
          stringData: { key },
        },
        "model-secret",
      );
    const original = await control("key");
    await secret(original.key);
    await applyAx(
      {
        apiVersion: "ax.io/v1alpha1",
        kind: "Gateway",
        metadata: { name: namespace, atespace: e.atespace },
        spec: {
          egress: [
            {
              https: {
                hostnames: [host],
                effects: {
                  replaceHeaders: [
                    {
                      header: "Authorization",
                      prefix: "Bearer ",
                      credentialUri: `ate-secret://k8s.io/default/${namespace}/model/key`,
                    },
                  ],
                },
              },
            },
          ],
        },
      },
      "gateway",
    );
    const sessions: Id.SessionId[] = [];
    for (let index = 0; index < 3; index++) {
      const name = namespace + "-" + index;
      const config = {
        plugins: ["/opt/abra/plugin"],
        agent: {
          probe: {
            description: "Native AX qualification",
            mode: "primary",
            permissions: [{ action: "*", resource: "*", effect: "allow" }],
          },
        },
        providers:
          index === 2
            ? {}
            : {
                fixture: {
                  package: "@opencode/ai/providers/openai-compatible",
                  settings: { baseURL: `https://${host}/v1`, apiKey: "ax-placeholder" },
                  models: { native: { capabilities: { tools: true } } },
                },
              },
      };
      await applyAx(
        {
          apiVersion: "ax.io/v1alpha1",
          kind: "Task",
          metadata: { name, atespace: e.atespace },
          spec: {
            workspace: { name: e.workspace },
            ...(index !== 2 && { gateway: { name: namespace } }),
            commands: [
              "/bin/sh",
              "-ec",
              'umask 077; printf %s "$ABRA_CONFIG" > /tmp/abra-worker.json; exec opencode serve --hostname 0.0.0.0 --port 4096',
            ],
            env: [
              { name: "HOME", value: "/home/node" },
              { name: "OPENCODE_SERVER_PASSWORD", value: nativeProtocolMarker },
              { name: "OPENCODE_CONFIG", value: "/tmp/abra-worker.json" },
              { name: "ABRA_CONFIG", value: JSON.stringify(config) },
            ],
          },
        },
        "task" + index,
      );
      const value = parse(await ax("get", "task", name));
      assert.equal(value.spec.profile, undefined);
      assert.ok(!JSON.stringify(value).includes(original.key));
      const task = { name, uid: value.metadata.uid, actor_uid: value.status.actorUid };
      tasks.push(task);
      await ax("resume", "task", name);
      sessions.push(Id.SessionId.make("ses_native" + index + randomUUID().replaceAll("-", "")));
    }
    const assertTask = async (index: number) => {
      const task = tasks[index],
        current = parse(await ax("get", "task", task.name));
      if (current.metadata.uid !== task.uid || current.status.actorUid !== task.actor_uid)
        throw new CrewError("SANDBOX_IDENTITY", "Original AX Task incarnation changed");
      if (current.status.state !== "TASK_STATE_RUNNING")
        throw new CrewError("SANDBOX_STOPPED", "Original AX Task is stopped");
    };
    const withClient = <A, E>(
      index: number,
      f: (client: import("@opencode/client/effect").OpenCodeClient) => Effect.Effect<A, E>,
    ) =>
      Effect.runPromise(
        actorClient(
          `https://127.0.0.1:${e.router_port}`,
          e.atespace + "/" + tasks[index].name,
          () => access.credentials(e).identity(),
          nativeProtocolMarker,
          () => assertTask(index),
          4096,
        ).pipe(Effect.flatMap(f), Effect.scoped, Effect.timeout("60 seconds")),
      );
    for (let index = 0; index < 3; index++)
      await withClient(index, (c) =>
        Effect.gen(function* () {
          yield* nativeDomain(c.rpc(workerChannel))
            .bind(
              {
                role: "apply",
                actor_uid: tasks[index].actor_uid,
                issue_id: Id.IssueId.make(namespace),
                execution_id: Id.ExecutionId.make(namespace),
                generation: 0,
                session_id: sessions[index],
                prompt_id: Id.MessageId.make("msg_native" + index),
              },
              { location: actorLocation },
            )
            .pipe(Effect.retry({ times: 20, schedule: Schedule.spaced("300 millis") }));
          yield* nativeDomain(c.session).create({
            id: sessions[index],
            location: actorLocation,
            agent: Agent.ID.make("probe"),
            ...(index !== 2 && {
              model: { providerID: Provider.ID.make("fixture"), id: Model.ID.make("native") },
            }),
          });
        }),
      );
    const shell = async (index: number, command: string) =>
      withClient(index, (c) =>
        Effect.gen(function* () {
          yield* nativeDomain(c.session).shell({ sessionID: sessions[index], command });
          const history = yield* nativeDomain(c.session).context({ sessionID: sessions[index] });
          const receipt = history.findLast((m) => m.type === "shell" && m.command === command);
          assert.ok(receipt?.type === "shell");
          assert.equal(receipt.exit, 0);
          const output = yield* nativeDomain(c.shell).output({
            id: receipt.shellID,
            ...actorLocation,
            limit: 32768,
          });
          return output.data.output;
        }),
      );
    await shell(0, "echo first > private-marker");
    await shell(1, "test ! -e private-marker; echo second > private-marker");
    assert.match(await shell(0, "cat private-marker"), /first/);
    const guest = await shell(
      0,
      "node -e 'console.log(JSON.stringify({env:process.env,config:require(\"/tmp/abra-worker.json\")}))'",
    );
    assert.ok(!guest.includes(original.key), "Real credential reached guest state");
    assert.ok(guest.includes(nativeProtocolMarker));
    const model = async (index: number, version: number) =>
      withClient(index, (c) =>
        Effect.gen(function* () {
          yield* nativeDomain(c.session).prompt({
            sessionID: sessions[index],
            id: Id.MessageId.make("msg_" + randomUUID().replaceAll("-", "")),
            text: "Report credential version",
            delivery: "queue",
          });
          yield* nativeDomain(c.experimental.session).wait({ sessionID: sessions[index] });
          const history = yield* nativeDomain(c.session).context({ sessionID: sessions[index] });
          const last = history.findLast((m) => m.type === "assistant");
          assert.ok(last?.type === "assistant");
          assert.ok(
            last.content.some(
              (p) => p.type === "text" && p.text.includes("AX credential version " + version),
            ),
          );
        }),
      );
    const neighborAccess = async (tls: boolean) =>
      JSON.parse(
        await k(
          "-n",
          namespace,
          "exec",
          "provider",
          "--",
          "node",
          "-e",
          tls
            ? `const s=require('node:tls').connect({host:'atenet-router.ate-system.svc.cluster.local',port:8444,rejectUnauthorized:false},()=>s.write('CONNECT ${tasks[0].name}:4096 HTTP/1.1\\r\\nHost: ${tasks[0].name}:4096\\r\\nate-target-actor: ${e.atespace}/${tasks[0].name}\\r\\n\\r\\n'));s.setTimeout(3000);s.on('data',d=>{console.log(JSON.stringify({status:d.toString().split('\\r\\n')[0]}));s.destroy()});s.on('error',()=>console.log(JSON.stringify({denied:true})));s.on('timeout',()=>{s.destroy();console.log(JSON.stringify({denied:true}))});`
            : `const q=require('node:http').request({host:'atenet-router.ate-system.svc.cluster.local',port:80,method:'CONNECT',path:'${tasks[0].name}:4096',headers:{host:'${tasks[0].name}:4096','ate-target-actor':'${e.atespace}/${tasks[0].name}'}});q.setTimeout(3000);q.on('connect',(r,s)=>{console.log(JSON.stringify({status:r.statusCode}));s.destroy()});q.on('error',()=>console.log(JSON.stringify({denied:true})));q.on('timeout',()=>{q.destroy()});q.end();`,
        ),
      );
    const neighborTLS = await neighborAccess(true);
    assert.ok(
      neighborTLS.denied || !String(neighborTLS.status).includes("200"),
      "An unauthenticated neighbor reached native control over TLS",
    );
    const neighborPlain = await neighborAccess(false);
    assert.notEqual(
      neighborPlain.status,
      200,
      "An unauthenticated neighbor reached native control over cleartext ingress",
    );
    await model(0, 1);
    await model(1, 1);
    const rotated = await control("rotate");
    await secret(rotated.key);
    const started = Date.now();
    // Refresh is polled with a read-only health request, never by replaying a model prompt.
    while (true) {
      const output = await shell(
        1,
        `node -e 'fetch("https://${host}/health",{headers:{authorization:"Bearer ax-placeholder"},signal:AbortSignal.timeout(3000)}).then(async r=>console.log(r.status))'`,
      );
      if (output.trim() === "200") break;
      assert.ok(
        Date.now() - started < 30000,
        "Credential refresh exceeded its qualification bound",
      );
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    const refresh = Date.now() - started;
    await model(0, 2);
    await model(1, 2);
    const denied = await shell(
      2,
      `node -e 'fetch("https://${host}/health",{headers:{authorization:"Bearer ax-placeholder"},signal:AbortSignal.timeout(3000)}).then(r=>{if(r.status===200)process.exit(1);console.log("denied")}).catch(()=>console.log("denied"))'`,
    );
    assert.match(denied, /denied/);
    await ax("suspend", "task", tasks[0].name);
    const beforeWithdrawal = (await control("state")).admissions;
    await assert.rejects(
      withClient(0, (c) =>
        nativeDomain(c.session).prompt({ sessionID: sessions[0], text: "revoked" }),
      ),
      /stopped/,
    );
    assert.equal((await control("state")).admissions, beforeWithdrawal);
    await model(1, 2);
    const originalTask = { ...tasks[0] };
    const { sessionId: _session, ...replacementSpec } = parse(
      await ax("get", "task", originalTask.name),
    ).spec;
    await ax("delete", "task", originalTask.name);
    await applyAx(
      {
        apiVersion: "ax.io/v1alpha1",
        kind: "Task",
        metadata: { name: originalTask.name, atespace: e.atespace },
        spec: replacementSpec,
      },
      "replacement",
    );
    const replacement = parse(await ax("get", "task", originalTask.name));
    const replacementTask = {
      name: originalTask.name,
      uid: replacement.metadata.uid,
      actor_uid: replacement.status.actorUid,
    };
    tasks[0] = replacementTask;
    await ax("resume", "task", replacementTask.name);
    assert.notEqual(replacementTask.uid, originalTask.uid);
    assert.notEqual(replacementTask.actor_uid, originalTask.actor_uid);
    const stale = Id.SessionId.make("ses_native_stale");
    await assert.rejects(
      Effect.runPromise(
        actorClient(
          `https://127.0.0.1:${e.router_port}`,
          e.atespace + "/" + originalTask.name,
          () => access.credentials(e).identity(),
          nativeProtocolMarker,
          async () => {
            const observed = parse(await ax("get", "task", originalTask.name));
            if (
              observed.metadata.uid !== originalTask.uid ||
              observed.status.actorUid !== originalTask.actor_uid
            )
              throw new CrewError("SANDBOX_IDENTITY", "Original AX Task incarnation changed");
          },
          4096,
        ).pipe(
          Effect.flatMap((c) =>
            nativeDomain(c.session).create({ id: stale, location: actorLocation }),
          ),
          Effect.scoped,
        ),
      ),
      /incarnation changed/,
    );
    const replacementSessions = await withClient(0, (c) =>
      nativeDomain(c.session)
        .list({})
        .pipe(Effect.retry({ times: 15, schedule: Schedule.spaced("300 millis") })),
    );
    assert.ok(!replacementSessions.data.some((session) => session.id === stale));
    const evidence = process.env.ABRACODE_TEST_EVIDENCE_DIR;
    if (evidence) {
      await mkdir(evidence, { recursive: true });
      await writeFile(
        join(evidence, "ax-native-qualification.json"),
        JSON.stringify(
          {
            tasks,
            shared_workspace: e.workspace,
            inherited_profile: true,
            independent_writes: true,
            guest_credentials: false,
            per_worker_native_secret: false,
            public_native_protocol_marker: true,
            replaced_original: originalTask,
            stale_replacement_input_refused: true,
            credential_refresh_ms: refresh,
            verifier_denied: true,
            revoked_task_stopped: true,
            other_task_continued: true,
            neighbor_tls: neighborTLS,
            neighbor_plain: neighborPlain,
            model_state: await control("state"),
          },
          null,
          2,
        ) + "\n",
      );
    }
  },
);
