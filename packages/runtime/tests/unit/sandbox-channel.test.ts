import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";

test("a sandbox candidate can complete task checkboxes and cannot rewrite approved planning text", async () => {
  const { git, temporaryGit } = await import("@abracode/agents/sandbox-git");
  const { checkCandidatePlan } = await import("../../src/git/approved-artifacts.ts");
  const { mkdir, writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  await temporaryGit(async (root) => {
    const change = Id.ChangeName.make("parse");
    const folder = join(root, "openspec/changes", change);
    await mkdir(folder, { recursive: true });
    await git(root, "init", "-q");
    await git(root, "config", "user.name", "Fixture");
    await git(root, "config", "user.email", "fixture@localhost");
    const file = join(folder, "tasks.md");
    await writeFile(file, "- [ ] Parse decimals\n");
    await git(root, "add", ".");
    const plan = Id.GitTree.make(await git(root, "write-tree"));
    const candidate = async (text: string) => {
      await writeFile(file, text);
      await git(root, "add", ".");
      await git(root, "commit", "-m", "Proposed change");
      return Id.Commit.make(await git(root, "rev-parse", "HEAD"));
    };
    await checkCandidatePlan(root, plan, await candidate("- [x] Parse decimals\n"), change);
    await assert.rejects(
      checkCandidatePlan(
        root,
        plan,
        await candidate("- [x] Parse decimals\nAdditional evidence\n"),
        change,
      ),
      /approved planning/,
    );
  });
});
