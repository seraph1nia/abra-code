import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, vi } from "vite-plus/test";
import { Schema } from "effect";
import { Commit, AbsolutePath } from "@abracode/contracts/identities";
import { CampaignCheckIdentity } from "@abracode/contracts/workflow/campaign-check";
import { campaignChecks } from "../../src/campaign-check.ts";
import { WorkerMailbox } from "../../src/worker-mailbox.ts";
import { git, temporaryGit, sourceBundle } from "../../src/sandbox-git.ts";

const store = () => {
  const values = new Map<string, Schema.Json>();
  return {
    get: async (key: string) => values.get(key),
    set: async (key: string, value: Schema.Json) => {
      values.set(key, value);
    },
    remove: async (key: string) => {
      values.delete(key);
    },
    scan: async ({ prefix }: { prefix: string }) => ({
      entries: [...values]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => ({ key, value })),
    }),
  };
};
const identity = (head: string) =>
  Schema.decodeSync(CampaignCheckIdentity)({
    kind: "campaign-check",
    campaign_id: "migration",
    stage: "expand",
    operation_id: "check-one",
    generation: 0,
    actor_uid: randomUUID(),
    input_hash: "b".repeat(64),
    head,
  });

test("campaign source and recovered command result retain their own identity without creating an issue assignment", async () => {
  await temporaryGit(async (source) =>
    temporaryGit(async (root) => {
      await git(source, "init", "-q");
      await git(
        source,
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@localhost",
        "commit",
        "--allow-empty",
        "-qm",
        "Source",
      );
      const head = Commit.make(await git(source, "rev-parse", "HEAD"));
      const storage = store();
      const ctx = { storage, location: { directory: AbsolutePath.make(root) } };
      const owner = campaignChecks(ctx);
      const bound = await owner.bind(identity(head));
      const request = {
        identity: bound,
        head,
        index: 0,
        deadline_ms: 5000,
        argv: ["node", "-e", "process.stdout.write('independent-check')"],
      };
      try {
        await owner.source({ identity: bound, data: await sourceBundle(source, head) });
        assert.equal((await owner.check(request)).state, "running");
        await vi.waitFor(async () => assert.equal((await owner.check(request)).state, "complete"));
        await owner.close();
        const restarted = campaignChecks(ctx);
        try {
          const result = await restarted.check(request);
          assert.equal(result.state, "complete");
          if (result.state !== "complete") throw Error("Expected retained result");
          assert.equal(result.result.output, "independent-check");
          assert.equal(result.result.mutated, false);
          assert.equal(await storage.get("assignment"), undefined);
          for (const changed of [
            { generation: 1 },
            { stage: "contract" },
            { actor_uid: randomUUID() },
            { input_hash: "c".repeat(64) },
          ])
            await assert.rejects(restarted.bind({ ...bound, ...changed }), /identity changed/);
          await assert.rejects(
            restarted.check({ ...request, argv: ["node", "-e", "process.exit(0)"] }),
            /ID reused/,
          );
          await assert.rejects(
            restarted.check({ ...request, head: Commit.make("a".repeat(40)) }),
            /source changed/,
          );
          await assert.rejects(
            new WorkerMailbox(storage).bind({
              browser_layout: "external-v1" as const,
              role: "apply" as const,
              actor_uid: bound.actor_uid,
              issue_id: "issue",
              execution_id: "execution",
              generation: 0,
              session_id: "ses_worker",
              prompt_id: "msg_worker",
            }),
            /another execution owner/,
          );
        } finally {
          await restarted.close();
        }
      } finally {
        await owner.close();
      }
    }),
  );
});

test("concurrent issue and campaign binding grants only one actor owner", async () => {
  await temporaryGit(async (root) => {
    const storage = store();
    const owner = campaignChecks({ storage, location: { directory: AbsolutePath.make(root) } });
    const mailbox = new WorkerMailbox(storage);
    const bound = identity("a".repeat(40));
    try {
      const outcomes = await Promise.allSettled([
        owner.bind(bound),
        mailbox.bind({
          browser_layout: "external-v1" as const,
          role: "apply" as const,
          actor_uid: bound.actor_uid,
          issue_id: "issue",
          execution_id: "execution",
          generation: 0,
          session_id: "ses_worker",
          prompt_id: "msg_worker",
        }),
      ]);
      assert.equal(outcomes.filter((o) => o.status === "fulfilled").length, 1);
      assert.equal(await storage.get("assignment"), undefined);
    } finally {
      await owner.close();
      await mailbox.close();
    }
  });
});
