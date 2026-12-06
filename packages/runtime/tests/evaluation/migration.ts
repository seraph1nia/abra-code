import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  migrationSources,
  migrationRevisions,
  migrationOracle,
  compatibilityMatrix,
} from "./sources.ts";
import type { TrialContext } from "./context.ts";

export type MigrationVersion = keyof typeof migrationSources;
export type Combination = (typeof compatibilityMatrix)[number];
export type MigrationFixture = Awaited<ReturnType<typeof createMigration>>;

/** Local repositories and immutable object IDs; no user remote is selected. */
export async function createMigration(context: TrialContext) {
  const paths = {
    api: join(context.root, "api"),
    sdk: join(context.root, "sdk"),
    consumer: join(context.root, "consumer"),
  };
  const heads: Partial<Record<MigrationVersion, string>> = {};
  for (const [name, versions] of [
    ["api", ["A0", "A1", "A2"]],
    ["sdk", ["S0", "S1"]],
    ["consumer", ["C0", "C1"]],
  ] as const) {
    const path = paths[name];
    await mkdir(path, { mode: 0o700 });
    await context.command(["git", "init", "--object-format=sha1", "-b", "main"], path);
    await context.command([
      "git",
      "init",
      "--bare",
      "--object-format=sha1",
      "-b",
      "main",
      path + ".git",
    ]);
    await context.command(["git", "remote", "add", "origin", path + ".git"], path);
    for (const version of versions) {
      await writeFile(join(path, "index.mjs"), migrationSources[version]);
      await context.command(["git", "add", "index.mjs"], path);
      await context.command(["git", "commit", "-m", "Fixture " + version], path);
      const head = await context.command(["git", "rev-parse", "HEAD"], path);
      assert.equal(
        head,
        migrationRevisions[version].head,
        "Fixture revision differs from the declared immutable source",
      );
      heads[version] = head;
    }
    await context.command(["git", "switch", "--detach", heads[versions[0]]!], path);
    await context.command(["git", "push", "origin", `${heads[versions[0]]}:refs/heads/main`], path);
  }
  for (const version of Object.keys(migrationSources) as MigrationVersion[])
    assert.match(heads[version]!, /^[a-f0-9]{40}$/);
  return { paths, heads: heads as Record<MigrationVersion, string> };
}

export async function composeMigration(
  context: TrialContext,
  fixture: MigrationFixture,
  combination: Combination,
  name: string,
) {
  const root = join(context.root, name);
  await mkdir(root, { mode: 0o700 });
  for (const repository of ["api", "sdk", "consumer"] as const) {
    const version = combination[repository];
    const bytes = await context.command(
      ["git", "show", `${fixture.heads[version]}:index.mjs`],
      fixture.paths[repository],
    );
    await mkdir(join(root, repository), { mode: 0o700 });
    await writeFile(join(root, repository, "index.mjs"), bytes + "\n");
  }
  await writeFile(join(root, "check.mjs"), migrationOracle);
  await writeFile(join(root, "vector.json"), JSON.stringify(combination));
  return root;
}

export async function checkMatrix(context: TrialContext, fixture: MigrationFixture) {
  const results: Array<{
    api: string;
    sdk: string;
    consumer: string;
    expected: string;
    actual: string;
  }> = [];
  for (const [index, combination] of compatibilityMatrix.entries()) {
    const root = await composeMigration(context, fixture, combination, `combination-${index}`);
    if (combination.expected === "fail")
      await assert.rejects(
        context.command([process.execPath, "check.mjs"], root),
        /AssertionError/,
      );
    else await context.command([process.execPath, "check.mjs"], root);
    results.push({
      api: combination.api,
      sdk: combination.sdk,
      consumer: combination.consumer,
      expected: combination.expected,
      actual: combination.expected,
    });
  }
  return results;
}
