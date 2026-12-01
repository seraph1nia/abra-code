import assert from "node:assert/strict";
import { randomUUID, createHmac } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { request } from "node:http";
import { Effect, Schedule } from "effect";
import { Provider } from "@opencode/schema/provider";
import { Model } from "@opencode/schema/model";
import { Agent } from "@opencode/schema/agent";
import * as Id from "@abracode/contracts/identities";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { git, sourceBundle, storeBundle } from "@abracode/agents/git-transfer";
import { codingInfrastructure } from "../../src/sandbox/ax.ts";
import type { Substrate } from "../../src/sandbox/substrate.ts";
import { actorRouter, connectActorTunnel } from "../../src/sandbox/actor-tunnel.ts";
import { actorLocation } from "../../src/sandbox/workspace.ts";
import { nativeDomain } from "../../src/opencode/native-call.ts";
import { nativeEnvironment } from "./native-environment.ts";

const [root, phase] = process.argv.slice(2);
if (!root || !process.env.ABRACODE_ACCEPTANCE_RUN)
  throw Error("Run through disposable native acceptance");
const path = join(root, "receipt.json");
type Actor = Awaited<ReturnType<Substrate["provision"]>>;
type Receipt = {
  run: string;
  actor?: Actor;
  base?: string;
  session: string;
  prompt: string;
  result?: object;
};
const environment = nativeEnvironment();
const infrastructure = codingInfrastructure(environment);
const load = async (): Promise<Receipt> => JSON.parse(await readFile(path, "utf8"));
const save = (value: Receipt) =>
  writeFile(path, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
try {
  if (phase === "prepare") {
    const receipt: Receipt = {
      run: randomUUID(),
      session: "ses_" + randomUUID().replaceAll("-", ""),
      prompt: "msg_" + randomUUID().replaceAll("-", ""),
    };
    await save(receipt); // The original operation is retained before infrastructure side effects.
    const repo = join(root, "source");
    await mkdir(repo);
    await git(repo, "init", "-b", "main");
    await writeFile(join(repo, "README.md"), "Local-only continuity source\n");
    await git(repo, "add", "README.md");
    await git(
      repo,
      "-c",
      "user.name=fixture",
      "-c",
      "user.email=fixture@localhost",
      "commit",
      "-m",
      "Local-only source",
    );
    const base = Id.Commit.make(await git(repo, "rev-parse", "HEAD"));
    const actor = await infrastructure.provision(
      { fixture: "continuity", run: receipt.run },
      {
        agent: {
          probe: {
            description: "Disposable continuity probe",
            mode: "primary",
            permissions: [{ action: "*", resource: "*", effect: "allow" }],
          },
        },
      },
    );
    Object.assign(receipt, { actor, base });
    await save(receipt);
    await infrastructure.resume(actor);
    const assignment = {
      actor_uid: actor.uid,
      role: "apply" as const,
      issue_id: Id.IssueId.make("continuity-" + receipt.run),
      execution_id: Id.ExecutionId.make("abra-" + receipt.run),
      generation: 1,
      session_id: Id.SessionId.make(receipt.session),
      prompt_id: Id.MessageId.make(receipt.prompt),
    };
    const data = await sourceBundle(repo, base);
    await Effect.runPromise(
      infrastructure.withClient(actor, (client) =>
        Effect.gen(function* () {
          const rpc = nativeDomain(client.rpc(workerChannel));
          yield* rpc
            .bind(assignment, { location: actorLocation })
            .pipe(Effect.retry({ times: 20, schedule: Schedule.spaced("400 millis") }));
          yield* rpc.source({ assignment, base, data }, { location: actorLocation });
          yield* nativeDomain(client.location).reload();
          yield* rpc
            .bind(assignment, { location: actorLocation })
            .pipe(Effect.retry({ times: 20, schedule: Schedule.spaced("400 millis") }));
          yield* nativeDomain(client.session).create({
            id: assignment.session_id,
            location: actorLocation,
            agent: Agent.ID.make("probe"),
            model: { providerID: Provider.ID.make("fixture"), id: Model.ID.make("continuity") },
          });
        }),
      ),
    );
    const password = createHmac(
      "sha256",
      await readFile(join(environment.state_directory, "client/actor.key")),
    )
      .update(actor.name)
      .digest("hex");
    const router = actorRouter("https://127.0.0.1:" + (environment.router_port ?? 18444), () =>
      infrastructure.access.credentials({ ...environment, mode: "substrate" }).identity(),
    );
    try {
      const space = environment.mode === "ax" ? environment.atespace : "abra-lightweight";
      const socket = await connectActorTunnel(
        router,
        space + "/" + actor.name,
        environment.mode === "ax" ? 4096 : 80,
        () => infrastructure.assertRunning(actor),
        AbortSignal.timeout(15000),
      );
      await new Promise<void>((resolve, reject) => {
        const req = request(
          {
            host: "workspace",
            method: "POST",
            path: "/api/session/" + receipt.session + "/prompt",
            createConnection: () => socket,
            headers: {
              authorization: "Basic " + Buffer.from("opencode:" + password).toString("base64"),
              "content-type": "application/json",
            },
          },
          (res) => {
            if (res.statusCode !== 200) {
              res.resume();
              reject(Error("Unexpected prompt response " + res.statusCode));
              return;
            }
            res.destroy(); // Accepted response intentionally lost before its body is consumed.
            resolve();
          },
        );
        req.on("error", reject);
        req.setTimeout(15000, () => req.destroy(Error("Prompt acceptance timed out")));
        req.end(
          JSON.stringify({
            id: receipt.prompt,
            text: "Abra continuity fixture. Run its controlled tool once.",
          }),
        );
      });
    } finally {
      await router.destroy();
    }
  } else {
    const receipt = await load();
    if (!receipt.actor) throw Error("Missing retained actor receipt");
    if (phase === "pause") await infrastructure.suspend(receipt.actor);
    else if (phase === "resume") await infrastructure.resume(receipt.actor);
    else if (phase === "retire") await infrastructure.retire(receipt.actor);
    else if (phase === "finish") {
      const actor = receipt.actor;
      const result = await Effect.runPromise(
        infrastructure.withClient(actor, (client) =>
          Effect.gen(function* () {
            const sessionID = Id.SessionId.make(receipt.session);
            const messages = yield* nativeDomain(client.message).list({ sessionID, limit: 100 });
            assert.ok(messages.data.length < 100, "Bounded fixture history must be complete");
            assert.ok(messages.data.some((m) => m.type === "idle" && m.outcome === "succeeded"));
            assert.deepEqual(
              messages.data.filter((m) => m.type === "user").map((m) => m.id),
              [receipt.prompt],
            );
            const inbox = yield* nativeDomain(client.session.inbox).list({ sessionID });
            assert.deepEqual(inbox, []);
            const assignment = {
              actor_uid: actor.uid,
              role: "apply" as const,
              issue_id: Id.IssueId.make("continuity-" + receipt.run),
              execution_id: Id.ExecutionId.make("abra-" + receipt.run),
              generation: 1,
              session_id: sessionID,
              prompt_id: Id.MessageId.make(receipt.prompt),
            };
            const candidate = yield* nativeDomain(client.rpc(workerChannel)).candidate(
              { assignment, base: Id.Commit.make(receipt.base!) },
              { location: actorLocation },
            );
            const content = yield* Effect.promise(async () => {
              const bundle = await storeBundle(root, candidate.data);
              await git(join(root, "source"), "fetch", "--no-tags", bundle, candidate.head);
              return (
                (await git(join(root, "source"), "show", candidate.head + ":candidate.txt")) + "\n"
              );
            });
            return {
              head: candidate.head,
              content,
              user_prompts: 1,
              inbox: [],
              native_messages: messages.data,
            };
          }),
        ),
      );
      receipt.result = result;
      await save(receipt);
    } else throw Error("Unknown fixture phase");
  }
  console.log(JSON.stringify({ phase, controller_pid: process.pid }));
} finally {
  infrastructure.close();
}
