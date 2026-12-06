import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID, createHash } from "node:crypto";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import { Effect, Schedule } from "effect";
import { test } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { git, sourceBundle } from "@abracode/agents/git-transfer";
import { Ax } from "../../src/sandbox/ax.ts";
import { CrewError } from "../../src/domain.ts";
import { nativeDomain } from "../../src/opencode/native-call.ts";
import { actorLocation } from "../../src/sandbox/workspace.ts";
import { nativeEnvironment } from "../helpers/native-environment.ts";
import { nativeProtocolMarker } from "../../src/sandbox/task.ts";

const execute = promisify(execFile);
test.skipIf(!process.env.ABRACODE_ACCEPTANCE_RUN || !process.env.ABRA_CODING_ENVIRONMENT)(
  "isolated AX operations preserve independent workspaces, snapshots and identity across database restore",
  { timeout: 420000 },
  async (t) => {
    const environment = nativeEnvironment();
    assert.equal(environment.mode, "ax");
    if (environment.mode !== "ax") throw Error("AX installation required");
    const root = await mkdtemp(join(tmpdir(), "abra-ax-operations-"));
    const infrastructure = new Ax(environment);
    const actors: Awaited<ReturnType<Ax["provision"]>>[] = [];
    const namespace = "abra-neighbor-" + randomUUID().slice(0, 8);
    const k = async (...args: string[]) =>
      (
        await execute("kubectl", ["--kubeconfig", process.env.ABRA_AX_ADMIN_KUBECONFIG!, ...args], {
          timeout: 120000,
          maxBuffer: 8 * 1024 * 1024,
        })
      ).stdout;
    const ax = async (...args: string[]) =>
      (
        await execute(process.env.ABRA_AX_BIN!, ["-a", environment.atespace, ...args], {
          timeout: 120000,
          env: { ...process.env, KUBECONFIG: process.env.ABRA_AX_ADMIN_KUBECONFIG! },
        })
      ).stdout;
    const server = async (replicas: number) => {
      await k("-n", "ax-system", "scale", "deployment/ax-server", "--replicas=" + replicas);
      if (replicas)
        await k("-n", "ax-system", "rollout", "status", "deployment/ax-server", "--timeout=90s");
      else
        await k(
          "-n",
          "ax-system",
          "wait",
          "--for=delete",
          "pod",
          "-l",
          "app.kubernetes.io/name=ax-server",
          "--timeout=90s",
        );
    };
    const postgres = (...args: string[]) =>
      k("-n", "ax-system", "exec", "ax-postgres-0", "--", ...args);
    const proof: Record<string, unknown> = {
      backend: "ax",
      environment,
      independent_workspaces: false,
    };
    const evidence = process.env.ABRACODE_TEST_EVIDENCE_DIR;
    const retain = async (stage: string) => {
      if (!evidence) return;
      await mkdir(evidence, { recursive: true });
      await writeFile(
        join(evidence, "ax-operations.json"),
        JSON.stringify({ complete: false, stage, ...proof }, null, 2) + "\n",
      );
    };
    t.onTestFinished(async () => {
      try {
        // Even a failed restore must bring back the owned server before exact cleanup.
        await server(1);
        for (const actor of actors) await infrastructure.retire(actor);
      } finally {
        infrastructure.close();
        await k("delete", "namespace", namespace, "--ignore-not-found", "--wait=false");
        await rm(root, { recursive: true, force: true });
      }
    }, 180000);
    await git(root, "init", "-b", "main");
    await writeFile(join(root, "README.md"), "Independent checkout\n");
    await git(root, "add", "README.md");
    await git(
      root,
      "-c",
      "user.name=fixture",
      "-c",
      "user.email=fixture@localhost",
      "commit",
      "-m",
      "Operations base",
    );
    const base = Id.Commit.make(await git(root, "rev-parse", "HEAD"));
    const data = await sourceBundle(root, base);
    const sessions: Id.SessionId[] = [];
    const startup: object[] = [];
    for (let index = 0; index < 2; index++) {
      const started = Date.now();
      const identity = { fixture: namespace, index };
      const actor = await infrastructure.provision(identity, {}, "commands");
      actors.push(actor);
      if (index === 0) {
        const concurrent = await Promise.all([
          infrastructure.provision(identity, {}, "commands", actor),
          infrastructure.provision(identity, {}, "commands", actor),
        ]);
        assert.deepEqual(concurrent, [actor, actor]);
      }
      const provisioned = Date.now();
      await infrastructure.resume(actor);
      startup.push({
        index,
        provision_ms: provisioned - started,
        resume_ms: Date.now() - provisioned,
      });
      const session = Id.SessionId.make("ses_operations" + index);
      sessions.push(session);
      const assignment = {
        browser_layout: "external-v1" as const,
        role: "apply" as const,
        actor_uid: actor.uid,
        issue_id: Id.IssueId.make(namespace),
        execution_id: Id.ExecutionId.make(namespace),
        generation: 0,
        session_id: session,
        prompt_id: Id.MessageId.make("msg_operations" + index),
      };
      await Effect.runPromise(
        infrastructure.withClient(actor, (client) =>
          Effect.gen(function* () {
            const rpc = nativeDomain(client.rpc(workerChannel));
            yield* rpc
              .bind(assignment, { location: actorLocation })
              .pipe(Effect.retry({ times: 15, schedule: Schedule.spaced("400 millis") }));
            yield* rpc.source({ assignment, base, data }, { location: actorLocation });
            yield* nativeDomain(client.location).reload();
            yield* rpc
              .bind(assignment, { location: actorLocation })
              .pipe(Effect.retry({ times: 15, schedule: Schedule.spaced("400 millis") }));
            yield* nativeDomain(client.session).create({ id: session, location: actorLocation });
          }),
        ),
      );
      const task = await ax("get", "task", actor.name);
      assert.equal(parse(task).spec.profile, undefined);
      assert.ok(task.includes(nativeProtocolMarker));
      assert.notEqual(parse(task).spec.debug, true);
      await assert.rejects(ax("ssh", actor.name, "--", "true"), /debug|disabled|not enabled/i);
    }
    const shell = async (index: number, command: string) =>
      Effect.runPromise(
        infrastructure.withClient(actors[index], (client) =>
          Effect.gen(function* () {
            const session = nativeDomain(client.session);
            yield* session.shell({ sessionID: sessions[index], command });
            const messages = yield* session.context({ sessionID: sessions[index] });
            const observation = messages.findLast(
              (message) => message.type === "shell" && message.command === command,
            );
            assert.ok(observation?.type === "shell");
            assert.equal(observation.status, "exited");
            const output = yield* nativeDomain(client.shell).output({
              id: observation.shellID,
              ...actorLocation,
              limit: 8192,
            });
            assert.equal(observation.exit, 0, output.data.output);
            return output.data.output;
          }),
        ),
      );
    const preparations = await Promise.all(
      [0, 1].map((index) => shell(index, "cat /opt/abra-workspace-prepared")),
    );
    assert.equal(
      preparations[0],
      preparations[1],
      "Both Tasks inherit the prepared Workspace snapshot",
    );
    proof.shared_preparation = { stamps: preparations.map((stamp) => stamp.trim()), reused: true };
    await shell(0, "echo first > private-marker; test $(git rev-parse HEAD) = " + base);
    await shell(1, "test ! -e private-marker; echo second > private-marker");
    assert.match(await shell(0, "cat private-marker"), /first/);
    proof.independent_workspaces = true;
    proof.actors = [...actors];
    proof.startup = startup;
    proof.debug_disabled = true;
    proof.task_metadata_has_no_worker_credentials = true;
    await k("create", "namespace", namespace);
    await k(
      "-n",
      namespace,
      "run",
      "neighbor",
      "--image=node:26.13.0-bookworm-slim@sha256:add5c17c14752c54d2f3d519ec46a3815684d41c33f198bcb09fb998f7dcbf68",
      "--overrides=" + JSON.stringify({ spec: { automountServiceAccountToken: false } }),
      "--command",
      "--",
      "node",
      "-e",
      "setInterval(()=>{},1000)",
    );
    await k("-n", namespace, "wait", "--for=condition=Ready", "pod/neighbor", "--timeout=90s");
    const neighbor = await k(
      "-n",
      namespace,
      "exec",
      "neighbor",
      "--",
      "node",
      "--input-type=module",
      "-e",
      "const {connect}=await import('node:net'); const s=connect(8080,'ax-server.ax-system.svc.cluster.local');s.setTimeout(1500);s.on('connect',()=>{s.destroy();process.exit(1)});s.on('timeout',()=>{s.destroy();console.log('denied')});s.on('error',()=>{console.log('denied')})",
    );
    assert.match(neighbor, /denied/);
    const outsider = await k(
      "auth",
      "can-i",
      "create",
      "pods/portforward",
      "-n",
      "ax-system",
      "--as=system:serviceaccount:" + namespace + ":default",
    ).catch((error: unknown) => {
      if (
        error &&
        typeof error === "object" &&
        "stdout" in error &&
        String(error.stdout).trim() === "no"
      )
        return "no";
      throw error;
    });
    assert.match(outsider, /no/);
    const canReadSecrets = await execute(
      "kubectl",
      [
        "--kubeconfig",
        join(environment.state_directory, "client/kubeconfig"),
        "auth",
        "can-i",
        "get",
        "secrets",
        "-n",
        "abra-client",
      ],
      { timeout: 10000 },
    )
      .then(({ stdout }) => stdout.trim())
      .catch((error: unknown) => {
        if (
          error &&
          typeof error === "object" &&
          "stdout" in error &&
          String(error.stdout).trim() === "no"
        )
          return "no";
        throw error;
      });
    assert.equal(canReadSecrets, "no");
    proof.routine_model_secrets_denied = true;
    proof.neighbor_api_denied = true;
    proof.neighbor_forward_denied = true;
    // Both command-only Tasks have no model configuration or Gateway. No model is admitted.
    for (const actor of actors)
      assert.equal(parse(await ax("get", "task", actor.name)).spec.gateway, undefined);
    const modelAdmissions = await Promise.all(
      actors.map((actor, index) =>
        Effect.runPromise(
          infrastructure.withClient(actor, (client) =>
            nativeDomain(client.message)
              .list({ sessionID: sessions[index], limit: 100 })
              .pipe(
                Effect.map((history) => {
                  assert.ok(history.data.length < 100);
                  return history.data.filter((message) => message.type === "user").length;
                }),
              ),
          ),
        ),
      ),
    );
    assert.deepEqual(modelAdmissions, [0, 0]);
    proof.command_only_model_admissions = modelAdmissions;
    await retain("before-restore");
    const restoreStarted = Date.now();
    for (const actor of actors) await infrastructure.suspend(actor);
    // Back up AX metadata while writers are quiescent; snapshots stay in Substrate custody.
    await server(0);
    await postgres("pg_dump", "-U", "ax", "-d", "ax", "-Fc", "-f", "/tmp/abra-restore.dump");
    await postgres(
      "pg_restore",
      "-U",
      "ax",
      "-d",
      "ax",
      "--clean",
      "--if-exists",
      "/tmp/abra-restore.dump",
    );
    await k("-n", "ax-system", "delete", "pod/ax-postgres-0", "--wait=true");
    await k("-n", "ax-system", "rollout", "status", "statefulset/ax-postgres", "--timeout=90s");
    await server(1);
    // The old connection died with the server; a fresh controller uses its routine identity.
    const fresh = new Ax(environment);
    try {
      await fresh.resume(actors[0]);
      assert.match(await shell(0, "cat private-marker"), /first/);
      await fresh.suspend(actors[0]);
      const before = parse(await ax("get", "task", actors[0].name));
      // Rehearse a stale restored Task UID without changing its native actor.
      const changed = randomUUID();
      const sql = `UPDATE tasks SET data=jsonb_set(data,'{metadata,uid}',to_jsonb('${changed}'::text)) WHERE atespace='${environment.atespace}' AND name='${actors[0].name}'`;
      await server(0);
      await postgres("psql", "-U", "ax", "-d", "ax", "-v", "ON_ERROR_STOP=1", "-c", sql);
      await server(1);
      await assert.rejects(fresh.resume(actors[0]), /incarnation changed/);
      await assert.rejects(fresh.retire(actors[0]), /incarnation changed/);
      const observed = parse(await ax("get", "task", actors[0].name));
      assert.equal(observed.status.actorUid, actors[0].uid);
      assert.equal(observed.status.state, "TASK_STATE_SUSPENDED");
      proof.restore_mismatch_preserved = {
        captured: before.metadata.uid,
        observed: changed,
        actor_uid: actors[0].uid,
        mutation_refused: true,
      };
      await server(0);
      await postgres(
        "psql",
        "-U",
        "ax",
        "-d",
        "ax",
        "-v",
        "ON_ERROR_STOP=1",
        "-c",
        sql.replace(changed, before.metadata.uid),
      );
      await server(1);
      proof.restore_same_task_and_snapshot = true;
      proof.restore_and_mismatch_ms = Date.now() - restoreStarted;
      await retain("restored-and-fenced");
    } catch (error) {
      if (error instanceof CrewError)
        proof.restore_error = { code: error.code, details: error.details };
      await retain("restore-failed");
      throw error;
    } finally {
      fresh.close();
    }
    for (const actor of actors) await infrastructure.retire(actor);
    proof.final_inventory = await infrastructure.listActorStates();
    assert.deepEqual(proof.final_inventory, []);
    actors.length = 0;
    proof.shared_workspace_survived = parse(
      await ax("get", "workspace", environment.workspace),
    ).metadata.uid;
    proof.shared_gateway_survived = parse(
      await ax("get", "gateway", environment.gateway),
    ).metadata.uid;
    const inventory = JSON.parse(await k("-n", "ax-system", "get", "pods", "-o", "json"));
    proof.installation_images = inventory.items.flatMap(
      (pod: any) =>
        pod.status.containerStatuses?.map((status: any) => ({
          name: status.name,
          image_id: status.imageID,
        })) ?? [],
    );
    proof.network_access = "../ax-native-qualification/ax-native-qualification.json";
    proof.complete = true;
    proof.proof_sha256 = createHash("sha256").update(JSON.stringify(proof)).digest("hex");
    if (evidence) {
      await mkdir(evidence, { recursive: true });
      await writeFile(join(evidence, "ax-operations.json"), JSON.stringify(proof, null, 2) + "\n");
    }
  },
);
