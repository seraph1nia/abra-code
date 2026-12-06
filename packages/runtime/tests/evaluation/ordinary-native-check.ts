import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Effect, Schedule, Schema } from "effect";
import {
  CampaignCheckIdentity,
  CampaignCommand,
  campaignCheckChannel,
} from "@abracode/contracts/workflow/campaign-check";
import { sourceBundle } from "@abracode/agents/git-transfer";
import { Ax } from "../../src/sandbox/ax.ts";
import { nativeDomain } from "../../src/opencode/native-call.ts";
import { actorLocation } from "../../src/sandbox/workspace.ts";
import { nativeEnvironment } from "../helpers/native-environment.ts";
import type { TrialContext } from "./context.ts";
import type { MigrationFixture } from "./migration.ts";
import type { CampaignInput } from "../../src/work/campaign.ts";
import { digest } from "./corpus.ts";
import { canonicalJSON } from "../../src/presentation/identity.ts";
import { eventually } from "../e2e/native-timing.ts";

/** Manual baseline oracle. It cannot grant a SQLite campaign stage clearance. */
export async function ordinaryNativeCheck(
  context: TrialContext,
  fixture: MigrationFixture,
  input: CampaignInput,
  stage: string,
  delivered: Record<string, any>,
  evidence: string,
) {
  const definition = input.stages.find((s) => s.key === stage)!;
  const directory = join(context.root, "ordinary-check-" + stage);
  await mkdir(directory, { mode: 0o700 });
  const initial = Object.fromEntries(input.repositories.map((r) => [r.repository_id, r.head]));
  const cases = [];
  for (const combination of definition.combinations) {
    const repositories = [];
    for (const [repository_id, member] of Object.entries(combination.sources)) {
      const head =
        member === "initial" ? initial[repository_id]! : delivered[member].delivered_commit;
      const path = `cases/${combination.key}/${repository_id}`;
      await mkdir(join(directory, path), { recursive: true, mode: 0o700 });
      const source = fixture.paths[repository_id as keyof typeof fixture.paths];
      // Git bytes only: all executable fixture checks run in the qualified command actor.
      if (member !== "initial")
        await context.command(
          ["git", "fetch", "origin", `refs/heads/${delivered[member].branch}`],
          source,
        );
      const bytes = await context.command(["git", "show", `${head}:index.mjs`], source);
      await writeFile(join(directory, path, "index.mjs"), bytes + "\n");
      repositories.push({ repository_id, head, path });
    }
    cases.push({ key: combination.key, repositories });
  }
  for (const file of definition.oracle.files) {
    await mkdir(join(directory, "oracle"), { recursive: true });
    await writeFile(join(directory, file.path), file.content);
  }
  await writeFile(join(directory, "manifest.json"), JSON.stringify({ stage, cases }));
  await context.command(["git", "init", "-b", "main"], directory);
  await context.command(["git", "add", "."], directory);
  await context.command(
    ["git", "commit", "-m", "Frozen ordinary baseline compatibility"],
    directory,
  );
  const head = await context.command(["git", "rev-parse", "HEAD"], directory);
  const intent = {
    kind: "campaign-check",
    campaign_id: "evaluation-ordinary-baseline",
    stage,
    operation_id: "ordinary-check-" + randomUUID(),
    generation: 0,
    input_hash: digest(canonicalJSON({ stage, cases, oracle: definition.oracle })),
    head,
  };
  const path = join(evidence, "ordinary-check-" + stage + ".json");
  const proof: Record<string, unknown> = {
    intent,
    cases,
    oracle: definition.oracle,
    authority: "manual observation only; no campaign persistence",
    cleanup: false,
  };
  await writeFile(path, JSON.stringify(proof, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  const retain = () => writeFile(path, JSON.stringify(proof, null, 2) + "\n", { mode: 0o600 });
  const tasks = new Ax(nativeEnvironment());
  let actor: Awaited<ReturnType<Ax["provision"]>> | undefined;
  try {
    await tasks.provision(intent, {}, "commands");
    // Lost reply is resolved by observation, never by a replacement allocation.
    actor = await tasks.observeProvision(intent, {}, "commands");
    proof.actor = actor;
    await retain();
    await tasks.resume(actor);
    const identity = Schema.decodeUnknownSync(CampaignCheckIdentity)({
      ...intent,
      actor_uid: actor.uid,
    });
    // Keep concrete RPC types inferred at each channel boundary.
    await Effect.runPromise(
      tasks
        .withClient(actor, (c) =>
          nativeDomain(c.rpc(campaignCheckChannel)).bind(identity, { location: actorLocation }),
        )
        .pipe(
          Effect.retry({ times: 20, schedule: Schedule.spaced("500 millis") }),
          Effect.timeout("30 seconds"),
        ),
    );
    const data = await sourceBundle(directory, identity.head);
    await Effect.runPromise(
      tasks.withClient(actor, (c) =>
        nativeDomain(c.rpc(campaignCheckChannel)).source(
          { identity, data },
          { location: actorLocation },
        ),
      ),
    );
    const results = [];
    for (const [index, command] of definition.oracle.commands.entries()) {
      const request = Schema.decodeSync(CampaignCommand)({
        identity,
        head,
        index,
        ...command,
      });
      const result = await eventually(async () => {
        const reply = await Effect.runPromise(
          tasks
            .withClient(actor!, (c) =>
              nativeDomain(c.rpc(campaignCheckChannel)).check(request, { location: actorLocation }),
            )
            .pipe(Effect.timeout("30 seconds")),
        );
        assert.notEqual(reply.state, "uncertain");
        return reply.state === "complete" ? reply.result : undefined;
      }, command.deadline_ms + 30000);
      results.push(result);
      proof.results = results;
      await retain();
      assert.equal(result.exit, 0);
      assert.equal(result.mutated || result.timed_out || result.overflow, false);
    }
    return proof;
  } finally {
    try {
      if (!actor)
        actor = await tasks.observeProvision(intent, {}, "commands").catch(() => undefined);
      if (actor) {
        await tasks.retire(actor, { timeout: 90000 });
        proof.cleanup = true;
      }
    } finally {
      tasks.close();
      await retain();
    }
  }
}
