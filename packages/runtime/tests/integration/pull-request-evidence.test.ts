import assert from "node:assert/strict";
import { copyFile, chmod, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import { GitHubDelivery } from "../../src/git/delivery.ts";
import { ProcessRunner } from "../../src/process.ts";
import { candidateFingerprint } from "../../src/sandbox/objects.ts";
import { captureEvidence } from "../../src/workflow/worker-evidence.ts";
import { run } from "../effects.ts";
import { fixture } from "../fixtures.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";

test("the owned PR preserves human text, recovers an attachment edit and retires a stale selection", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const p = (await run(f.records.project(Id.RepositoryId.make("api"))))!;
  const script = join(f.root, "forge.mjs");
  const file = join(f.root, "forge-state.json");
  await copyFile(new URL("../e2e/forge.mjs", import.meta.url), script);
  await chmod(script, 0o700);
  await writeFile(file, JSON.stringify({ remote: p.remote }));
  const state = async () => JSON.parse(await readFile(file, "utf8"));
  const forge = new GitHubDelivery(
    f.git,
    new ProcessRunner(),
    Id.Executable.make(script),
    f.records.store,
  );
  const commit = Id.Commit.make(await run(f.git.run(p.path, ["rev-parse", "HEAD"])));
  const fingerprint = candidateFingerprint(commit);
  const session = Id.SessionId.make("ses_review");
  const { execution } = await retainedExecution({ object_directory: p.path });
  const evidence = await run(
    captureEvidence(
      f.records.store,
      execution,
      session,
      {
        kind: "screenshot",
        request_id: Id.RequestId.make("visible-counter"),
        path: Id.RelativePath.make("counter.png"),
        description: "Counter after increment",
        claimed_revision: commit,
      },
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1cAAAAASUVORK5CYII=",
        "base64",
      ),
    ),
  );
  await run(evidence.persist);
  const text = "Counter display\n## Supplied heading\n<!-- abracode:summary:end -->";
  const e = {
    ...execution,
    intent: { title: "Show the counter", description: text },
    worker_evidence: [evidence.receipt],
    verification_receipt: { at: Id.timestampAt(0), commands: [["pnpm", "check"]], fingerprint },
    review_receipt: {
      session_id: session,
      head: commit,
      findings: "Counter increments.",
      passed: true,
      fingerprint,
    },
  };
  const publication = { commit, destination: { kind: "initial" as const } };
  const project = { ...p, delivery: "github-pr" as const };
  const first = await run(forge.deliver(project, e, publication, true));
  assert.ok(first.pr);
  const before = await state();
  assert.match(before.pr.body, /Controller checks.*Passed on the target/);
  assert.match(before.pr.body, /Independent Review.*Counter increments/);
  assert.match(before.pr.body, /Draft publication/);
  assert.ok(before.pr.body.indexOf("Counter increments.") < before.pr.body.indexOf("<details>"));
  assert.match(before.pr.body, /&lt;!-- abracode:summary:end --&gt;/);
  assert.equal(before.pr.body.split("\n## Supplied heading").length, 1);
  assert.equal(before.uploads, undefined);
  const prefix =
    "A human attachment ![original](./abra-" + evidence.receipt.hash.slice(0, 20) + "-0.png)\n\n";
  const suffix = "\n\nHuman follow-up.\n";
  await writeFile(
    file,
    JSON.stringify({
      ...before,
      fail_after_attachment: true,
      pr: { ...before.pr, body: prefix + before.pr.body + suffix },
    }),
  );
  const selected = {
    ...e,
    review_receipt: {
      ...e.review_receipt,
      pr_screenshot: {
        repository_id: p.id,
        request_id: evidence.receipt.request_id,
        hash: evidence.receipt.hash,
        caption: "The visible count is one.",
      },
    },
  };
  const result = await run(forge.deliver(project, selected, publication));
  assert.equal(result.screenshot_warning, undefined);
  assert.equal(result.pr, first.pr);
  const attached = await state();
  assert.equal(attached.uploads.length, 1);
  assert.equal(attached.uploads[0].hash, evidence.receipt.hash);
  assert.match(attached.uploads[0].filename, /-1\.png$/);
  assert.ok(attached.pr.body.startsWith(prefix) && attached.pr.body.endsWith(suffix));
  assert.match(attached.pr.body, /The visible count is one.*Worker-reported revision/);
  assert.equal(attached.pr.body.split("https://github.com/user-attachments/assets/").length, 2);
  await run(forge.deliver(project, selected, publication));
  assert.deepEqual(await state(), attached);
  const changed = {
    ...selected,
    review_receipt: { ...selected.review_receipt, head: Id.Commit.make("b".repeat(40)) },
  };
  await run(forge.deliver(project, changed, publication));
  const retired = await state();
  assert.ok(!retired.pr.body.includes("user-attachments/assets/"));
  assert.ok(retired.pr.body.startsWith(prefix) && retired.pr.body.endsWith(suffix));
  await run(
    f.records.store.set(
      Id.StorageKey.make("work/evidence/bytes/" + evidence.receipt.hash),
      "corrupt",
    ),
  );
  const unavailable = await run(forge.deliver(project, selected, publication));
  assert.equal(unavailable.pr, first.pr);
  assert.match(unavailable.screenshot_warning!, /Screenshot unavailable/);
  assert.equal((await state()).uploads.length, 1);
});
