import { run } from "../effects.ts";
import { importBundle } from "../../src/sandbox/adoption.ts";
import { Commit } from "@abracode/contracts/identities";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { candidateBundle, git, temporaryGit } from "@abracode/agents/sandbox-git";

test("bare candidate import rejects a substituted head or base before retaining the submitted objects", async () => {
  await temporaryGit(async (writer) => {
    const command = (...args: string[]) => git(writer, ...args);
    await command("init", "-q");
    await command("config", "user.name", "Abra fixture");
    await command("config", "user.email", "fixture@example.invalid");
    await command("commit", "--allow-empty", "-qm", "Issue base");
    const base = Commit.make(await command("rev-parse", "HEAD"));
    await temporaryGit(async (objects) => {
      await git(objects, "init", "--bare", "-q");
      await git(objects, "fetch", writer, base + ":refs/abra/base");
      await writeFile(join(writer, "change.txt"), "reviewed\n");
      const bundle = await candidateBundle(writer, base);
      const head = Commit.make(bundle.head);
      const offer = { head, data: bundle.data };
      await assert.rejects(run(importBundle(objects, base, { ...offer, head: base })), /rejected/);
      await assert.rejects(run(importBundle(objects, head, offer)), /rejected/);
      await assert.rejects(git(objects, "cat-file", "-e", head));
      await run(importBundle(objects, base, offer));
      assert.equal(await git(objects, "show", head + ":change.txt"), "reviewed");
    });
  });
});
