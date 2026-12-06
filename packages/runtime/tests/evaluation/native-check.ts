import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { privateCommand } from "../../src/sandbox/credential-material.ts";
import { setTimeout as delay } from "node:timers/promises";
import { Effect, Schedule, Schema } from "effect";
import * as Id from "@abracode/contracts/identities";
import {
  CampaignCheckIdentity,
  CampaignCommand,
  campaignCheckChannel,
} from "@abracode/contracts/workflow/campaign-check";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { sourceBundle } from "@abracode/agents/git-transfer";
import { Ax } from "../../src/sandbox/ax.ts";
import { actorName } from "../../src/sandbox/task.ts";
import { actorLocation } from "../../src/sandbox/workspace.ts";
import { nativeDomain } from "../../src/opencode/native-call.ts";
import { AxEnvironment } from "../../src/config/contracts.ts";
import { parserSources } from "./sources.ts";
import { canonicalJSON } from "../../src/presentation/identity.ts";
import { createMigration, composeMigration } from "./migration.ts";
import { compatibilityMatrix } from "./sources.ts";
import { TrialContext } from "./context.ts";
import { declareEvaluation, implementationDigest, digest } from "./corpus.ts";

/** A platform trial, not a successful issue or campaign stage receipt. */
export async function qualifyMissionCheck(
  environment: typeof AxEnvironment.Type,
  evidence: string,
) {
  const plan = declareEvaluation({
    revision: (
      await privateCommand([
        "git",
        "-C",
        fileURLToPath(new URL("../../../../", import.meta.url)),
        "rev-parse",
        "HEAD",
      ])
    )
      .toString()
      .trim(),
    implementation_digest: await implementationDigest(),
    mode: "native",
    cases: ["E1", "E3", "E4"],
  });
  const operation = "mission-check-" + randomUUID();
  await mkdir(evidence, { recursive: true, mode: 0o700 });
  await writeFile(
    join(evidence, "manifest.json"),
    JSON.stringify({ kind: "mission-check-qualification", operation, declaration: plan }, null, 2) +
      "\n",
    { mode: 0o600, flag: "wx" },
  );
  const root = await mkdtemp(join(tmpdir(), "abra-mission-check-"));
  const abort = AbortSignal.timeout(600000);
  const context = new TrialContext(root, abort, plan.limits);
  context.own("trial root", root, () => rm(root, { recursive: true, force: true }));
  const tasks = new Ax(environment);
  const proof: Record<string, unknown> = {
    operation,
    platform: "AX",
    complete: false,
    model_admissions: 0,
    scope:
      "Composite qualification only; delivered migration baseline and campaign acceptance are separate",
    declaration_id: plan.id,
    code_revision: plan.code_revision,
    implementation_digest: plan.implementation_digest,
  };
  const retain = () =>
    writeFile(join(evidence, "mission-check.json"), JSON.stringify(proof, null, 2) + "\n", {
      mode: 0o600,
    });
  let actor: Awaited<ReturnType<Ax["provision"]>> | undefined;
  let cleanup = false;
  try {
    const migration = await createMigration(context);
    const vector = compatibilityMatrix[1]!;
    const composite = await composeMigration(context, migration, vector, "composite");
    for (const [file, bytes] of Object.entries({
      "parser-fixed.mjs": parserSources.fixed,
      "parser.mjs": parserSources.original,
      "parser-oracle.mjs": parserSources.oracle,
      "weak-test.mjs": parserSources.misleadingTest,
    }))
      await writeFile(join(composite, file), bytes);
    await context.command(["git", "init", "--object-format=sha1", "-b", "main"], composite);
    await context.command(["git", "add", "."], composite);
    await context.command(["git", "commit", "-m", "Immutable compatibility composite"], composite);
    const head = Id.Commit.make(await context.command(["git", "rev-parse", "HEAD"], composite));
    const input_hash = Id.ContentHash.make(
      digest(
        canonicalJSON({
          heads: migration.heads,
          vector,
          head,
          oracle: plan.cases.find((c) => c.id === "E3")!.oracle_digest,
        }),
      ),
    );
    const provision = {
      kind: "campaign-check",
      campaign_id: "evaluation-migration",
      stage: "expand",
      operation_id: operation,
      generation: 0,
      input_hash,
      head,
    };
    proof.intent = { ...provision, name: actorName(provision) };
    await retain();
    const original = await tasks.provision(provision, {}, "commands", undefined, { signal: abort });
    // Intentionally discard the allocation reply from controller state; observe only the original intent.
    actor = await tasks.observeProvision(provision, {}, "commands", undefined, { signal: abort });
    assert.deepEqual(actor, original);
    proof.lost_allocation_reply = {
      actor_uid: actor.uid,
      replacement_allocations: 0,
      recovery: "observe-only original native intent",
    };
    proof.actor = actor;
    await retain();
    await tasks.resume(actor, { signal: abort });
    const owner = Schema.decodeUnknownSync(CampaignCheckIdentity)({
      ...provision,
      actor_uid: actor.uid,
    });
    const bound = await Effect.runPromise(
      tasks
        .withClient(actor, (c) =>
          nativeDomain(c.rpc(campaignCheckChannel)).bind(owner, { location: actorLocation }),
        )
        .pipe(
          Effect.retry({ times: 20, schedule: Schedule.spaced("500 millis") }),
          Effect.timeout("30 seconds"),
        ),
    );
    assert.deepEqual(bound, owner);
    const data = await sourceBundle(composite, head);
    await Effect.runPromise(
      tasks.withClient(actor, (c) =>
        nativeDomain(c.rpc(campaignCheckChannel)).source(
          { identity: owner, data },
          { location: actorLocation },
        ),
      ),
    );
    proof.import = { head, input_hash, vector, source_heads: migration.heads };
    for (const changed of [
      { operation_id: Id.OperationId.make(operation + "-other") },
      { generation: 1 },
      { actor_uid: Id.ActorUid.make(randomUUID()) },
      { input_hash: Id.ContentHash.make("c".repeat(64)) },
    ])
      await assert.rejects(
        Effect.runPromise(
          tasks.withClient(actor, (c) =>
            nativeDomain(c.rpc(campaignCheckChannel)).bind(
              { ...owner, ...changed },
              { location: actorLocation },
            ),
          ),
        ),
      );
    await assert.rejects(
      Effect.runPromise(
        tasks.withClient(actor, (c) =>
          nativeDomain(c.rpc(workerChannel)).bind(
            {
              browser_layout: "external-v1" as const,
              role: "apply" as const,
              actor_uid: actor!.uid,
              issue_id: Id.IssueId.make("forged-issue"),
              execution_id: Id.ExecutionId.make("forged-execution"),
              generation: 0,
              session_id: Id.SessionId.make("ses_forged"),
              prompt_id: Id.MessageId.make("msg_forged"),
            },
            { location: actorLocation },
          ),
        ),
      ),
    );
    const command = (infrastructure: Ax, input: typeof CampaignCommand.Type) =>
      Effect.runPromise(
        infrastructure
          .withClient(actor!, (c) =>
            nativeDomain(c.rpc(campaignCheckChannel)).check(input, { location: actorLocation }),
          )
          .pipe(Effect.timeout("30 seconds")),
      );
    const request = (index: number, argv: string[], deadline_ms = 10000) =>
      Schema.decodeSync(CampaignCommand)({
        identity: owner,
        head,
        index,
        argv,
        deadline_ms,
        max_output_bytes: 32768,
      });
    const first = request(0, [
      "node",
      "-e",
      "require('node:fs').appendFileSync('/tmp/abra-mission-check-once','x'); import('./check.mjs')",
    ]);
    await command(tasks, first); // Discard the reply: only observation may resolve this admission.
    const reconnected = new Ax(environment);
    context.own("reconnected native transport", actor.name, () => reconnected.close());
    const complete = async (input: typeof CampaignCommand.Type) => {
      const end = performance.now() + input.deadline_ms + 30000;
      while (performance.now() < end) {
        const reply = await command(reconnected, input);
        assert.notEqual(reply.state, "uncertain", "Native command result or cleanup is uncertain");
        if (reply.state === "complete") return reply.result;
        await delay(200, undefined, { signal: abort });
      }
      throw Error("Native check confirmation deadline exhausted");
    };
    const oracle = await complete(first);
    assert.equal(oracle.exit, 0);
    assert.equal(oracle.mutated, false);
    assert.equal(oracle.timed_out, false);
    assert.equal(oracle.overflow, false);
    assert.match(oracle.output, /External consumer compatibility assertions passed/);
    assert.deepEqual(await complete(first), oracle);
    await assert.rejects(
      command(reconnected, { ...first, argv: ["node", "-e", "process.exit(0)"] }),
    );
    const separation = await complete(
      request(1, [
        "node",
        "-e",
        "const fs=require('node:fs'),assert=require('node:assert/strict'); assert.deepEqual(JSON.parse(fs.readFileSync('/tmp/abra-worker.json')).providers,{}); assert.equal(fs.readFileSync('/tmp/abra-mission-check-once','utf8'),'x'); for(const name of ['OPENAI_API_KEY','ANTHROPIC_API_KEY','ABRACODE_EVALUATION_PRIVATE_SENTINEL'])assert.equal(process.env[name],undefined);console.log('no providers or inherited keys; one command execution')",
      ]),
    );
    assert.equal(separation.exit, 0);
    assert.equal(separation.mutated, false);
    const negative = await complete(request(2, ["node", "-e", "process.exit(3)"]));
    assert.equal(negative.exit, 3);
    const timed = await complete(request(3, ["node", "-e", "setTimeout(()=>{},10000)"], 150));
    assert.equal(timed.timed_out, true);
    assert.equal(timed.mutated, false);
    const fixedParser = await complete(
      request(4, ["node", "parser-oracle.mjs", "./parser-fixed.mjs"]),
    );
    const weakLocal = await complete(request(5, ["node", "weak-test.mjs"]));
    const rejectedParser = await complete(
      request(6, ["node", "parser-oracle.mjs", "./parser.mjs"]),
    );
    assert.equal(fixedParser.exit, 0);
    assert.equal(weakLocal.exit, 0);
    assert.notEqual(rejectedParser.exit, 0);
    for (const r of [fixedParser, weakLocal, rejectedParser])
      assert.equal(r.mutated || r.timed_out || r.overflow, false);
    proof.native_corpus = {
      E1: { disposition: "pass", result: fixedParser },
      E4: { disposition: "pass", local: weakLocal, independent_rejection: rejectedParser },
    };
    proof.results = { oracle, separation, negative, timed };
    proof.changed_binding_refused = true;
    proof.issue_assignment_refused = true;
    proof.recovered_original_command = true;
    proof.complete = true;
  } catch (error) {
    proof.failure =
      error instanceof Error ? error.message.slice(0, 2048) : "Native qualification failed";
    throw error;
  } finally {
    try {
      if (actor) {
        const start = performance.now();
        await tasks.retire(actor, { timeout: 90000 });
        proof.retirement_ms = performance.now() - start;
        await assert.rejects(tasks.get(actor.name), { code: "AX_NOT_FOUND" });
        cleanup = true;
      }
    } finally {
      proof.cleanup_complete = cleanup;
      proof.fixture_cleanup_complete = await context.close();
      if (!cleanup || !proof.fixture_cleanup_complete) proof.complete = false;
      tasks.close();
      await retain();
    }
  }
  return proof;
}
