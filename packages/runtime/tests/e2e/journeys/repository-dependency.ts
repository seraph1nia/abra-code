import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TrialContext } from "../../evaluation/context.ts";
import type { Declaration } from "../../evaluation/corpus.ts";
import { createMigration } from "../../evaluation/migration.ts";
import { migrationBatch } from "../../evaluation/migration-batch.ts";
import { migrationSources } from "../../evaluation/sources.ts";
import { nativeEnvironment } from "../../helpers/native-environment.ts";
import type { NativeHarness } from "../native-harness.ts";
import { eventually } from "../native-timing.ts";
import { answerCheckpoint } from "./approval-browser.ts";
import { registerEvaluationProjects } from "./evaluation-projects.ts";

export async function repositoryDependency(h: NativeHarness, limits: Declaration["limits"]) {
  const sources = join(h.root, "dependency-sources");
  await mkdir(sources, { mode: 0o700 });
  const context = new TrialContext(sources, AbortSignal.timeout(600000), limits);
  const fixture = await createMigration(context, ["api", "consumer"]);
  const repositories = ["api", "consumer"] as const;
  await registerEvaluationProjects(
    h,
    repositories.map((id) => ({
      id,
      path: fixture.paths[id],
      coding_execution: nativeEnvironment(),
      target_branch: "main",
      delivery: "branch",
      verification: [["node", "--check", "index.mjs"]],
    })),
  );
  const create = () => h.invoke("abra_work_create_batch", migrationBatch);
  const batch = await create();
  assert.deepEqual(
    (await create()).tasks.map(({ issue }: { issue: { id: string } }) => issue.id),
    batch.tasks.map(({ issue }: { issue: { id: string } }) => issue.id),
  );
  const member = (key: string) =>
    batch.tasks.find((row: { client_key: string }) => row.client_key === key).issue.id;
  const api = member("api-expand"),
    consumer = member("consumer-migrate");
  assert.notEqual(api, consumer);
  const start = (issue_id: string) => h.invoke("abra_work_start", { issue_id });
  await assert.rejects(start(consumer), /NOT_READY|dependency/i);
  const proof = [];
  const injectLostPush = process.env.ABRACODE_TEST_LOST_BRANCH_ACK === "1";
  let restartedAfterPush = false;
  for (const [repository, issue, version] of [
    ["api", api, "A1"],
    ["consumer", consumer, "C1"],
  ] as const) {
    await start(issue);
    const approval = await h.invoke("abra_work_approve", { issue_id: issue, kind: "plan" });
    if (approval.form_id) await answerCheckpoint(h, approval.form_id, "approve", issue);
    const delivered = await eventually(async () => {
      if (injectLostPush && repository === "api" && !restartedAfterPush) {
        const pushes = await readFile(join(h.root, "branch-pushes.log"), "utf8").catch(
          () => undefined,
        );
        if (pushes) {
          const { execution } = await h.invoke("abra_work_status", { issue_id: issue });
          assert.equal(execution.current_phase, "delivering");
          assert.match(pushes, new RegExp(`^${execution.finishing.publication.commit}:`));
          restartedAfterPush = true;
          await h.restart(5000);
          return undefined;
        }
      }
      const row = await h.observeWork(issue);
      if (!["completed", "failed", "blocked", "recovery_required"].includes(row.phase ?? ""))
        return undefined;
      const { execution } = await h.invoke("abra_work_status", { issue_id: issue });
      if (execution.current_phase === "completed") return execution;
      throw Object.assign(Error(execution.error_or_recovery_reason ?? execution.current_phase), {
        terminal: true,
      });
    }, 180000);
    assert.ok(delivered.verification_receipt);
    assert.ok(delivered.review_receipt?.passed);
    assert.notEqual(delivered.review_session_id, delivered.apply_session_id);
    assert.ok(delivered.delivery_receipt);
    assert.equal(delivered.retirement?.actors, "confirmed");
    const remote = fixture.paths[repository] + ".git";
    assert.equal(
      await context.command([
        "git",
        "--git-dir",
        remote,
        "rev-parse",
        "refs/heads/" + delivered.branch,
      ]),
      delivered.delivered_commit,
    );
    assert.equal(
      await context.command([
        "git",
        "--git-dir",
        remote,
        "show",
        delivered.delivered_commit + ":index.mjs",
      ]),
      migrationSources[version].trim(),
    );
    proof.push({
      repository,
      issue,
      review: delivered.review_session_id,
      revision: delivered.delivered_commit,
    });
  }
  const publication = injectLostPush
    ? {
        restarted_after_lost_push: restartedAfterPush,
        successful_pushes: (await readFile(join(h.root, "branch-pushes.log"), "utf8"))
          .trim()
          .split("\n"),
      }
    : undefined;
  if (publication) {
    assert.equal(publication.restarted_after_lost_push, true);
    assert.equal(publication.successful_pushes.length, 2);
    assert.equal(new Set(publication.successful_pushes).size, 2);
  }
  await writeFile(
    join(h.evidenceDirectory!, "repository-dependency.json"),
    JSON.stringify(
      {
        early_consumer_admission: "refused",
        delivery_order: proof,
        publication,
      },
      null,
      2,
    ) + "\n",
    { mode: 0o600, flag: "wx" },
  );
  return { early_consumer_admission: "refused", deliveries: proof };
}
