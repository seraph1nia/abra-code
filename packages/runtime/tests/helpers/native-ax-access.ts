import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Schedule } from "effect";
import type { TestContext } from "vite-plus/test";
import { Agent } from "@opencode/schema/agent";
import { Provider } from "@opencode/schema/provider";
import { Model } from "@opencode/schema/model";
import * as Id from "@abracode/contracts/identities";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { Ax } from "../../src/sandbox/ax.ts";
import { nativeDomain } from "../../src/opencode/native-call.ts";
import { actorLocation } from "../../src/sandbox/workspace.ts";
import { nativeEnvironment } from "./native-environment.ts";

const execute = promisify(execFile);
export async function qualifyAxAccess(t: TestContext) {
  const environment = nativeEnvironment();
  if (environment.mode !== "ax") throw Error("Disposable AX installation required");
  const root = await mkdtemp(join(tmpdir(), "abra-ax-access-"));
  const infrastructure = new Ax(environment);
  const namespace = "abra-access-" + randomUUID().slice(0, 8);
  const host = `provider.${namespace}.svc.cluster.local`;
  const actors: Awaited<ReturnType<Ax["provision"]>>[] = [];
  const providerPath = join(environment.state_directory, "client/provider.json");
  const original = await readFile(providerPath);
  const k = async (...args: string[]) =>
    (
      await execute(
        "kubectl",
        ["--kubeconfig", join(environment.state_directory, "admin/kubeconfig"), ...args],
        { timeout: 120000 },
      )
    ).stdout;
  const ax = async (...args: string[]) => {
    await infrastructure.access.axReady(environment);
    return (
      await execute(
        join(environment.state_directory, "bin/ax"),
        ["--server", `127.0.0.1:${environment.ax_port}`, "-a", environment.atespace, ...args],
        { timeout: 120000 },
      )
    ).stdout;
  };
  let gateway = false;
  t.onTestFinished(async () => {
    try {
      for (const actor of actors) await infrastructure.retire(actor);
    } finally {
      await writeFile(providerPath, original, { mode: 0o600 });
      if (gateway) await ax("delete", "gateway", namespace);
      infrastructure.close();
      await k("delete", "namespace", namespace, "--ignore-not-found", "--wait=false");
      await rm(root, { recursive: true, force: true });
    }
  }, 120000);
  await k("create", "namespace", namespace);
  await k(
    "-n",
    namespace,
    "create",
    "configmap",
    "fixture",
    "--from-file=provider.mjs=scripts/sandbox/proof/rotation-provider.mjs",
  );
  const manifest = join(root, "pod.json");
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
                volumeMounts: [{ name: "fixture", mountPath: "/fixture", readOnly: true }],
              },
            ],
            volumes: [{ name: "fixture", configMap: { name: "fixture" } }],
          },
        },
        {
          apiVersion: "v1",
          kind: "Service",
          metadata: { name: "provider", namespace },
          spec: { selector: { app: "provider" }, ports: [{ port: 80, targetPort: 8080 }] },
        },
      ],
    }),
  );
  await k("apply", "-f", manifest);
  await k("-n", namespace, "wait", "--for=condition=Ready", "pod/provider", "--timeout=90s");
  const declaration = {
    apiVersion: "ax.io/v1alpha1",
    kind: "Gateway",
    metadata: { name: namespace, atespace: environment.atespace },
    spec: { egress: [{ http: { hostnames: [host], ports: { numbers: [80] } } }] },
  };
  const gatewayPath = join(root, "gateway.json");
  await writeFile(gatewayPath, JSON.stringify(declaration));
  await ax("apply", "-f", gatewayPath);
  gateway = true;
  await writeFile(
    providerPath,
    JSON.stringify({
      providers: {
        fixture: {
          package: "@opencode/ai/providers/openai-compatible",
          settings: { baseURL: `http://${host}/v1`, apiKey: "fixture-virtual-key" },
          models: { rotation: { capabilities: { tools: true } } },
        },
      },
      hostnames: [host],
    }),
    { mode: 0o600 },
  );
  const scoped = new Ax({ ...environment, gateway: namespace }, infrastructure.access);
  const sessions: Id.SessionId[] = [];
  for (let index = 0; index < 3; index++) {
    const actor = await scoped.provision(
      { fixture: namespace, index },
      {
        agent: {
          probe: {
            description: "Network qualification",
            mode: "primary",
            permissions: [{ action: "*", resource: "*", effect: "allow" }],
          },
        },
      },
      index === 2,
    );
    actors.push(actor);
    await scoped.resume(actor);
    const session = Id.SessionId.make("ses_access" + index);
    sessions.push(session);
    const assignment = {
      role: "apply" as const,
      actor_uid: actor.uid,
      issue_id: Id.IssueId.make(namespace),
      execution_id: Id.ExecutionId.make(namespace),
      generation: 0,
      session_id: session,
      prompt_id: Id.MessageId.make("msg_access" + index),
    };
    await Effect.runPromise(
      scoped.withClient(actor, (client) =>
        Effect.gen(function* () {
          yield* nativeDomain(client.rpc(workerChannel))
            .bind(assignment, { location: actorLocation })
            .pipe(Effect.retry({ times: 15, schedule: Schedule.spaced("400 millis") }));
          yield* nativeDomain(client.session).create({
            id: session,
            location: actorLocation,
            agent: Agent.ID.make("probe"),
            ...(index !== 2 && {
              model: { providerID: Provider.ID.make("fixture"), id: Model.ID.make("rotation") },
            }),
          });
        }),
      ),
    );
    assert.ok(!(await ax("get", "task", actor.name)).includes("fixture-virtual-key"));
  }
  const model = async (index: number, version: number) =>
    Effect.runPromise(
      scoped.withClient(actors[index], (client) =>
        Effect.gen(function* () {
          const session = nativeDomain(client.session);
          yield* session.prompt({
            sessionID: sessions[index],
            id: Id.MessageId.make("msg_" + randomUUID().replaceAll("-", "")),
            text: "Report credential version",
            delivery: "queue",
          });
          yield* nativeDomain(client.experimental.session).wait({ sessionID: sessions[index] });
          const history = yield* session.context({ sessionID: sessions[index] });
          const last = history.findLast((message) => message.type === "assistant");
          assert.ok(last?.type === "assistant");
          assert.ok(
            last.content.some(
              (part) => part.type === "text" && part.text.includes("Credential version " + version),
            ),
          );
        }),
      ),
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
        `fetch('http://127.0.0.1:8082/${path}',{method:'POST'}).then(async r=>console.log(JSON.stringify(await r.json())))`,
      ),
    );
  await model(0, 1);
  await model(1, 1);
  const rotated = await control("rotate");
  assert.equal(rotated.rejected_old_key, true);
  await model(0, 2);
  await model(1, 2);
  await scoped.suspend(actors[0]);
  const before = await control("state");
  await assert.rejects(
    Effect.runPromise(
      scoped.withClient(actors[0], (client) =>
        nativeDomain(client.session).prompt({ sessionID: sessions[0], text: "revoked input" }),
      ),
    ),
    /not running|stopped/,
  );
  assert.equal((await control("state")).worker_admissions, before.worker_admissions);
  // Gateway edits alone leave copied grants effective. Withdrawal uses confirmed stop.
  await writeFile(gatewayPath, JSON.stringify({ ...declaration, spec: { egress: [] } }));
  await ax("apply", "-f", gatewayPath);
  await model(1, 2);
  const denied = await Effect.runPromise(
    scoped.withClient(actors[2], (client) =>
      Effect.gen(function* () {
        const command = `node --input-type=module -e "try { const r=await fetch('http://${host}/health',{signal:AbortSignal.timeout(2000)}); if(r.status===200)process.exit(1); } catch {} console.log('egress denied')"`;
        const session = nativeDomain(client.session);
        yield* session.shell({ sessionID: sessions[2], command });
        const history = yield* session.context({ sessionID: sessions[2] });
        assert.equal(history.filter((message) => message.type === "user").length, 0);
        const shell = history.findLast((message) => message.type === "shell");
        assert.ok(shell?.type === "shell");
        assert.equal(shell.exit, 0);
        return true;
      }),
    ),
  );
  const after = await control("state");
  assert.equal(after.worker_admissions, 5);
  assert.equal(after.admissions, after.worker_admissions + after.auxiliary_admissions);
  const evidence = process.env.ABRACODE_TEST_EVIDENCE_DIR;
  if (evidence) {
    await mkdir(evidence, { recursive: true });
    await writeFile(
      join(evidence, "ax-access.json"),
      JSON.stringify(
        {
          actors,
          rotated,
          before_withdrawal: before,
          after,
          denied_verifier_egress: denied,
          verifier_model_prompts: 0,
          revoked_task_suspended: true,
          other_task_continued: true,
          gateway_edits_do_not_withdraw_copied_grants: true,
          upstream:
            "service-account-free controlled HTTP gateway and upstream; no user provider keys were modified",
        },
        null,
        2,
      ) + "\n",
    );
  }
}
