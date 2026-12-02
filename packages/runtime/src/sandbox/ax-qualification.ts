import { randomUUID } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect, Schedule, Schema } from "effect";
import { Code, ConnectError } from "@connectrpc/connect";
import { Agent } from "@opencode/schema/agent";
import { ActorUid } from "@abracode/contracts/primitives";
import * as Id from "@abracode/contracts/identities";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { Ax } from "./ax.ts";
import { AxQualification, axRelease, captureAx, publicAxProviders } from "./ax-contract.ts";
import { SandboxAccess } from "./access.ts";
import { nativeProtocolMarker, type ActorIdentity } from "./task.ts";
import { actorLocation } from "./workspace.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import type { AxEnvironment } from "../config/contracts.ts";
import { sha256Json } from "../digest.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import { CrewError } from "../errors.ts";

export const AxProbeOptions = Schema.Struct({
  providers: Schema.Record(Schema.String, Schema.Json),
  requests: Schema.Array(Schema.Struct({ url: Schema.String, status: Schema.Int })).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(16),
  ),
  preparation_marker: Schema.String.check(Schema.isPattern(/^\/opt\/[a-zA-Z0-9_/-]+$/)),
});
const atomicJson = async (path: string, value: unknown) => {
  const temporary = path + "." + randomUUID();
  await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
  await rename(temporary, path);
};

/** Operator-only probes use fresh names and the actual declared shared resources.
 * No receipt bypass is available through managed provision(). */
export async function qualifyAx(
  e: typeof AxEnvironment.Type,
  options: typeof AxProbeOptions.Type,
  evidence: string,
  signal: AbortSignal,
) {
  const access = new SandboxAccess();
  const tasks = new Ax(e, access);
  const id = "abra-qualify-" + randomUUID().slice(0, 8);
  const owned: { name: string; actor?: ActorIdentity }[] = [];
  const sessions: Id.SessionId[] = [];
  const proof: Record<string, unknown> = {
    version: 1,
    run: id,
    complete: false,
    release: axRelease,
    stages: [],
  };
  const stages: string[] = [];
  await mkdir(evidence, { recursive: true, mode: 0o700 });
  const retain = () => atomicJson(join(evidence, id + ".json"), { ...proof, stages, owned });
  const check = () => signal.throwIfAborted();
  const call = async (method: string, input: unknown) => {
    await access.axReady(e);
    return access.axApi(e).call(method, input, 90000);
  };
  let receipt: typeof AxQualification.Type | undefined;
  let failed = false;
  let failureCode = "AX_PROBE_UNCONFIRMED";
  let cleanupComplete = true;
  const cleanup = async () => {
    for (const entry of owned) {
      try {
        if (entry.actor) await tasks.retire(entry.actor);
        else {
          const observed = await call("GetTask", { atespace: e.atespace, name: entry.name });
          const captured = Schema.decodeUnknownSync(
            Schema.Struct({
              metadata: Schema.Struct({
                uid: Schema.String,
                labels: Schema.Record(Schema.String, Schema.String),
              }),
            }),
          )(observed);
          if (captured.metadata.labels["abra-qualification"] !== id)
            throw Error("Probe ownership conflict");
          await call("DeleteTask", { atespace: e.atespace, name: entry.name });
          if (await access.actorExists(e, entry.name)) throw Error("Probe deletion is incomplete");
        }
      } catch (error) {
        if (ConnectError.from(error).code !== Code.NotFound) cleanupComplete = false;
        else {
          try {
            if (await access.actorExists(e, entry.name)) cleanupComplete = false;
          } catch {
            cleanupComplete = false;
          }
        }
      }
    }
  };
  try {
    const shared = await tasks.inspectResources();
    const inputs = await access.qualificationInputs(e);
    const profile = inputs.declarations.find((d) => d.key === "profile");
    if (!profile || !Schema.is(ActorUid)(profile.uid))
      throw Error("Qualified profile UID unavailable");
    const declaration = JSON.stringify(options.providers);
    if (!publicAxProviders(options.providers))
      throw Error("Provider configuration must contain public HTTPS settings and placeholders");
    for (const request of options.requests) {
      const url = new URL(request.url);
      if (
        url.protocol !== "https:" ||
        url.port ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        !declaration.includes(url.hostname)
      )
        throw Error("Probe must use a declared HTTPS provider origin");
    }
    proof.inputs = inputs;
    proof.shared = shared;
    await retain();
    for (let index = 0; index < 3; index++) {
      check();
      const name = id + "-" + index;
      const gateway = index === 2 ? shared.verification_gateway : shared.gateway;
      const config = {
        plugins: ["/opt/abra/plugin"],
        agent: {
          probe: {
            description: "AX installation qualification",
            mode: "primary",
            permissions: [{ action: "*", resource: "*", effect: "allow" }],
          },
        },
        providers: index === 2 ? {} : options.providers,
      };
      const spec = {
        workspace: { name: e.workspace },
        ...(gateway && { gateway: { name: gateway.metadata.name } }),
        commands: [
          "/bin/sh",
          "-ec",
          'umask 077; printf %s "$ABRA_CONFIG" > /tmp/abra-worker.json; exec opencode serve --hostname 0.0.0.0 --port 4096',
        ],
        env: [
          { name: "HOME", value: "/home/node" },
          { name: "OPENCODE_CONFIG", value: "/tmp/abra-worker.json" },
          { name: "OPENCODE_SERVER_PASSWORD", value: nativeProtocolMarker },
          { name: "ABRA_CONFIG", value: JSON.stringify(config) },
        ],
      };
      owned.push({ name }); // Register cleanup before allocation, including lost replies.
      await retain();
      await call("CreateTask", {
        task: {
          apiVersion: "ax.io/v1alpha1",
          kind: "Task",
          metadata: { name, atespace: e.atespace, labels: { "abra-qualification": id } },
          spec: {
            ...spec,
            config: {
              abra: {
                version: axRelease.intent_version,
                revision: axRelease.ax_revision,
                operation: id,
                configuration: sha256Json(config),
                launch: sha256Json(spec),
                profile_uid: profile.uid,
                workspace: captureAx(shared.workspace, sha256Json),
                ...(gateway && { gateway: captureAx(gateway, sha256Json) }),
              },
            },
          },
        },
      });
      const task = await tasks.get(name);
      if (!task.status.actorUid) throw Error("Probe actor receipt unavailable");
      const actor: ActorIdentity = {
        name,
        uid: task.status.actorUid,
        profile_uid: profile.uid,
        ax: {
          installation_uid: e.installation_uid,
          atespace: e.atespace,
          task_uid: task.metadata.uid,
        },
      };
      owned[index].actor = actor;
      await retain();
      await tasks.resume(actor);
      const session = Id.SessionId.make("ses_" + id.replaceAll("-", "") + index);
      sessions.push(session);
      await Effect.runPromise(
        tasks
          .withClient(actor, (c) =>
            Effect.gen(function* () {
              const existing = yield* nativeDomain(c.session).list({});
              if (existing.data.length)
                return yield* new CrewError(
                  "AX_PROBE",
                  "Shared preparation contains native sessions",
                );
              yield* nativeDomain(c.rpc(workerChannel)).bind(
                {
                  role: "apply",
                  actor_uid: actor.uid,
                  issue_id: Id.IssueId.make(id),
                  execution_id: Id.ExecutionId.make(id),
                  generation: 0,
                  session_id: session,
                  prompt_id: Id.MessageId.make("msg_" + id + index),
                },
                { location: actorLocation },
              );
              yield* nativeDomain(c.session).create({
                id: session,
                location: actorLocation,
                agent: Agent.ID.make("probe"),
              });
            }),
          )
          .pipe(
            Effect.retry({ times: 15, schedule: Schedule.spaced("400 millis") }),
            Effect.timeout("30 seconds"),
          ),
      );
    }
    const shell = async (index: number, command: string) => {
      check();
      return Effect.runPromise(
        tasks
          .withClient(owned[index].actor!, (c) =>
            Effect.gen(function* () {
              yield* nativeDomain(c.session).shell({ sessionID: sessions[index], command });
              const history = yield* nativeDomain(c.session).context({
                sessionID: sessions[index],
              });
              const result = history.findLast((m) => m.type === "shell" && m.command === command);
              if (!result || result.type !== "shell" || result.exit !== 0)
                return yield* new CrewError("AX_PROBE", "Qualification command failed");
              return (yield* nativeDomain(c.shell).output({
                id: result.shellID,
                ...actorLocation,
                limit: 32768,
              })).data.output.trim();
            }),
          )
          .pipe(Effect.timeout("30 seconds")),
      );
    };
    const marker = options.preparation_marker;
    const prepared = await Promise.all([shell(0, "cat " + marker), shell(1, "cat " + marker)]);
    if (!prepared[0] || prepared[0] !== prepared[1])
      throw Error("Shared preparation was not reused");
    await shell(0, "echo first > private-marker");
    await shell(1, "test ! -e private-marker; echo second > private-marker");
    if ((await shell(0, "cat private-marker")) !== "first")
      throw Error("Task writes are not independent");
    stages.push("shared-preparation-independent-writes-native-authentication");
    const program =
      "const fs=require('node:fs');const nonce=require('node:crypto').randomUUID();let count=0;setInterval(()=>fs.writeFileSync('/tmp/abra-memory.json',JSON.stringify({nonce,count:++count})),200)";
    await shell(
      0,
      "printf %s '" +
        program.replaceAll("'", "'\\''") +
        "' > /tmp/abra-memory.cjs; node /tmp/abra-memory.cjs >/tmp/abra-memory.log 2>&1 < /dev/null &",
    );
    const memory = async () => JSON.parse(await shell(0, "cat /tmp/abra-memory.json"));
    await new Promise((resolve) => setTimeout(resolve, 600));
    const before = await memory();
    await tasks.suspend(owned[0].actor!);
    await tasks.resume(owned[0].actor!);
    await new Promise((resolve) => setTimeout(resolve, 600));
    const after = await memory();
    if (before.nonce !== after.nonce || after.count <= before.count)
      throw Error("Running process memory did not continue");
    stages.push("memory-continuity");
    for (const request of options.requests) {
      const js = (denied: boolean) =>
        `fetch(${JSON.stringify(request.url)},{headers:{authorization:'Bearer ax-placeholder'},signal:AbortSignal.timeout(5000)}).then(r=>{if(${denied ? "r.status===" : "r.status!=="}${request.status})process.exit(1);console.log('passed')}).catch(()=>{${denied ? "console.log('passed')" : "process.exit(1)"}})`;
      for (const index of [0, 1])
        await shell(index, "node -e " + "'" + js(false).replaceAll("'", "'\\''") + "'");
      await shell(2, "node -e '" + js(true).replaceAll("'", "'\\''") + "'");
    }
    const target = owned[0].name + ":4096";
    for (const tls of [false, true]) {
      const request = `CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\nate-target-actor: ${e.atespace}/${owned[0].name}\r\n\r\n`;
      const bypass = tls
        ? `const s=require('node:tls').connect({host:'atenet-router.ate-system.svc.cluster.local',port:8444,rejectUnauthorized:false},()=>s.write(${JSON.stringify(request)}));s.setTimeout(3000);s.on('data',d=>{if(d.toString().split('\\r\\n')[0].includes('200'))process.exit(1);s.destroy()});s.on('error',()=>{});s.on('timeout',()=>s.destroy())`
        : `const q=require('node:http').request({host:'atenet-router.ate-system.svc.cluster.local',port:80,method:'CONNECT',path:${JSON.stringify(target)},headers:{'ate-target-actor':${JSON.stringify(e.atespace + "/" + owned[0].name)}}});q.setTimeout(3000);q.on('connect',(r,s)=>{if(r.statusCode===200)process.exit(1);s.destroy()});q.on('error',()=>{});q.on('timeout',()=>q.destroy());q.end()`;
      await shell(2, "node -e '" + bypass.replaceAll("'", "'\\''") + "'");
    }
    stages.push("writer-provider-access-command-isolation-no-key-rotation");
    if (
      canonicalJSON(inputs) !== canonicalJSON(await access.qualificationInputs(e)) ||
      canonicalJSON(shared) !== canonicalJSON(await tasks.inspectResources())
    )
      throw Error("Inputs changed during qualification");
    receipt = Schema.decodeSync(AxQualification)({
      version: axRelease.qualification_version,
      ax_revision: axRelease.ax_revision,
      substrate_revision: axRelease.substrate_revision,
      installation_uid: e.installation_uid,
      atespace: e.atespace,
      workspace: captureAx(shared.workspace, sha256Json),
      gateway: captureAx(shared.gateway, sha256Json),
      verification_gateway:
        shared.verification_gateway && captureAx(shared.verification_gateway, sha256Json),
      profile_uid: profile.uid,
      profile: "memory",
      inputs,
      providers: options.providers,
      workloads: { writer: true, commands: true },
    });
  } catch (error) {
    failed = true;
    failureCode = signal.aborted
      ? "AX_PROBE_INTERRUPTED"
      : error instanceof CrewError
        ? error.code
        : "AX_PROBE_UNCONFIRMED";
  } finally {
    await cleanup();
    if (!cleanupComplete) {
      failed = true;
      failureCode = "AX_CLEANUP_UNCONFIRMED";
    }
    proof.cleanup_complete = cleanupComplete;
    if (failed)
      proof.failure = { code: failureCode, after_stage: stages.at(-1) ?? "initial observations" };
    proof.complete = !failed && !!receipt && !signal.aborted;
    await retain();
    access.close();
  }
  if (failed || !receipt)
    throw new CrewError(
      "AX_QUALIFICATION_FAILED",
      "AX qualification did not pass (" +
        failureCode +
        ") or cleanup is unconfirmed. Inspect the sanitized probe ledger; no new receipt was issued.",
    );
  check();
  const directory = join(e.state_directory, "ax/native");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await atomicJson(join(directory, receipt.workspace.uid + ".json"), receipt);
  return receipt;
}
