import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "vite-plus/test";
import { git, temporaryGit } from "@abracode/agents/git-transfer";
import { AbsolutePath, ChangeName, GitTree } from "@abracode/contracts/identities";
import { Git } from "../../src/git/repository.ts";
import { ProcessRunner } from "../../src/process.ts";
import { run } from "../effects.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { CheckpointEvidence } from "../../src/workflow/authorization.ts";
import { approvedPlanAvailable } from "../../src/workflow/read-model/archived-plans.ts";
import * as Id from "@abracode/contracts/identities";

test("retained planning deltas validate Git objects in a bare repository and fence both endpoints", async () => {
  await temporaryGit(async (root) => {
    const objects = AbsolutePath.make(root);
    await git(root, "init", "--bare", "-q");
    const blob = await git(root, "hash-object", "-w", "/dev/null");
    const tree = async (path: string, mode = "100644") => {
      let oid = blob,
        entryMode = mode;
      for (const part of path.split("/").reverse()) {
        oid = execFileSync("git", ["mktree"], {
          cwd: root,
          input: `${entryMode} ${entryMode === "040000" ? "tree" : "blob"} ${oid}\t${part}\n`,
          encoding: "utf8",
        }).trim();
        entryMode = "040000";
      }
      return GitTree.make(oid);
    };
    const empty = GitTree.make(await git(root, "hash-object", "-w", "-t", "tree", "/dev/null"));
    const adapter = new Git(new ProcessRunner());
    const change = ChangeName.make("sample");
    const valid = await tree("openspec/changes/sample/proposal.md");
    await run(adapter.planningDelta(objects, empty, valid, change));
    const evidence = new CheckpointEvidence(adapter);
    const f = await retainedExecution({
      object_directory: objects,
      base_commit: Id.Commit.make(empty),
      target_branch: Id.BranchName.make("main"),
      approved_plan_tree: valid,
      openspec_change: change,
    });
    const fingerprint = (await run(evidence.plan(f.execution)))!;
    const approved = {
      ...f.execution,
      plan_fingerprint: fingerprint,
      approval_receipts: [
        {
          kind: "plan" as const,
          fingerprint,
          form_id: Id.FormId.make("frm_plan"),
          session_id: Id.SessionId.make("ses_supervisor"),
          authorized_at: Id.timestampAt(1),
        },
      ],
    };
    await run(evidence.assertPlan(approved));
    const available = (execution: typeof f.execution) =>
      run(approvedPlanAvailable(adapter, evidence, execution));
    assert.equal(await available(approved), true);
    assert.equal(await available({ ...approved, approval_receipts: [] }), false);
    assert.equal(await available({ ...approved, workflow_policy: "lightweight-fix" }), false);
    assert.equal(await available({ ...approved, approved_plan_tree: empty }), false);
    assert.equal(
      await available({
        ...approved,
        approved_plan_tree: await tree("openspec/changes/sample/tasks.md"),
      }),
      false,
    );
    assert.equal(
      await available({
        ...approved,
        archive_path: Id.RelativePath.make("openspec/changes/archive/2026-12-06-sample"),
      }),
      false,
    );
    await assert.rejects(
      run(
        evidence.assertPlan({
          ...approved,
          approved_plan_tree: await tree("openspec/changes/sample/tasks.md"),
        }),
      ),
      /changed/,
    );
    for (const path of [
      "src/app.ts",
      "openspec/changes/other/tasks.md",
      "openspec/changes/sample/.GiT/config",
    ]) {
      await assert.rejects(run(adapter.planningDelta(objects, empty, await tree(path), change)));
    }
    const metadata = await tree("openspec/changes/sample/.openspec.yaml");
    await run(adapter.planningDelta(objects, empty, metadata, change, true));
    await assert.rejects(run(adapter.planningDelta(objects, empty, metadata, change, false)));
    for (const mode of ["100755", "120000"]) {
      const forbidden = await tree("openspec/changes/sample/proposal.md", mode);
      await assert.rejects(run(adapter.planningDelta(objects, empty, forbidden, change)));
      await assert.rejects(run(adapter.planningDelta(objects, forbidden, empty, change)));
    }
  });
});
