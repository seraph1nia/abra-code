import assert from "node:assert/strict";
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { ChangeName, GitTree } from "@abracode/contracts/identities";
import { git, checkoutSource, sourceBundle, temporaryGit } from "../../src/sandbox-git.ts";
import { workingTree, capturePlan, installPlan } from "../../src/plan-transfer.ts";

test("Explore returns only its plan to the original checkout and keeps the actor's Git checkout and ignored dependencies", async () => {
  await temporaryGit((host) =>
    temporaryGit(async (actor) => {
      await git(host, "init", "-q");
      await writeFile(join(host, ".gitignore"), "node_modules/\n");
      await git(host, "add", ".gitignore");
      await git(
        host,
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@localhost",
        "commit",
        "-m",
        "Base",
      );
      const base = await git(host, "rev-parse", "HEAD"),
        tree = GitTree.make(await git(host, "write-tree"));
      const change = ChangeName.make("parser"),
        folder = "openspec/changes/parser";
      await mkdir(join(host, folder), { recursive: true });
      await writeFile(join(host, folder, ".openspec.yaml"), "schema: spec-driven\n");
      const seed = await capturePlan(host, tree, change, true);
      await checkoutSource(actor, base, await sourceBundle(host, base));
      assert.equal(await git(actor, "remote"), "");
      assert.equal(await git(actor, "config", "user.email"), "worker@localhost");
      await installPlan(actor, seed, change, true);
      await mkdir(join(actor, "node_modules"));
      await writeFile(join(actor, "node_modules", "cache"), "retained");
      await writeFile(join(actor, folder, "tasks.md"), "- [ ] Parse decimals\n");
      const plan = await capturePlan(actor, seed.after, change);
      await writeFile(join(host, folder, "local.md"), "supervisor edit");
      await assert.rejects(installPlan(host, plan, change), /changed after admission/);
      const { unlink } = await import("node:fs/promises");
      await unlink(join(host, folder, "local.md"));
      await installPlan(host, plan, change);
      await installPlan(host, plan, change);
      assert.equal(await workingTree(host), plan.after);
      assert.equal(await git(host, "rev-parse", "HEAD"), base);
      assert.equal(await readFile(join(actor, "node_modules/cache"), "utf8"), "retained");
      await symlink("/tmp", join(actor, folder, "alias"));
      await assert.rejects(capturePlan(actor, seed.after, change), /outside/);
      await unlink(join(actor, folder, "alias"));
      await writeFile(join(actor, "parser.mjs"), "unauthorized");
      await assert.rejects(capturePlan(actor, seed.after, change), /outside/);
    }),
  );
});

test("a later controller revision can advance a retained clean actor checkout and preserves local edits on conflict", async () => {
  await temporaryGit((host) =>
    temporaryGit(async (actor) => {
      await git(host, "init", "-q");
      await git(host, "config", "user.name", "Fixture");
      await git(host, "config", "user.email", "fixture@localhost");
      await writeFile(join(host, "parser"), "base\n");
      await git(host, "add", ".");
      await git(host, "commit", "-m", "Initial");
      const first = await git(host, "rev-parse", "HEAD");
      await checkoutSource(actor, first, await sourceBundle(host, first));
      await writeFile(join(host, "parser"), "revision\n");
      await git(host, "commit", "-am", "Controller revision");
      const next = await git(host, "rev-parse", "HEAD"),
        data = await sourceBundle(host, next);
      await writeFile(join(actor, "parser"), "in progress\n");
      await assert.rejects(checkoutSource(actor, next, data, first), /local changes/);
      assert.equal(await readFile(join(actor, "parser"), "utf8"), "in progress\n");
      await writeFile(join(actor, "parser"), "base\n");
      await assert.rejects(checkoutSource(actor, next, data, "0".repeat(40)), /another revision/);
      await checkoutSource(actor, next, data, first);
      assert.equal(await git(actor, "rev-parse", "HEAD"), next);
    }),
  );
});
