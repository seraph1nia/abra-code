import { Effect } from "effect";
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { run } from "../effects.ts";
import { repo } from "../fixtures.ts";
import { removeFixture } from "../helpers/resources.ts";
import { AbsolutePath, Executable, RelativePath } from "@abracode/contracts/identities";
import { Git } from "../../src/git/repository.ts";
import { ProcessRunner } from "../../src/process.ts";
import { readReviewChanges } from "../../src/git/review-changes.ts";

test("the real OCR delegate reconciles range and workspace against the final net patch", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "abra-ocr-"));
  t.onTestFinished(() => removeFixture(root));
  const dir = AbsolutePath.make(await run(repo(root, "project")));
  const git = new Git(new ProcessRunner());
  const write = (name: string, content: string) => writeFile(join(dir, name), content);
  await write("restored.ts", "original\n");
  await run(git.run(dir, ["add", "."]));
  await run(git.run(dir, ["commit", "-m", "Retained base"]));
  const base = await run(git.head(dir));
  await write("restored.ts", "temporary\n");
  await write("mixed.ts", "committed\n");
  await write("committed.ts", "range only\n");
  await run(git.run(dir, ["add", "."]));
  await run(git.run(dir, ["commit", "-m", "Work on the task"]));
  await write("restored.ts", "original\n");
  await write("mixed.ts", "staged\n");
  await run(git.run(dir, ["add", "mixed.ts"]));
  await write("mixed.ts", "final\n");
  await write("-fresh.ts", "new file\n");
  await write("README.md", "accepted documentation\n");
  await run(git.run(dir, ["add", "."]));
  await run(git.run(dir, ["commit", "-m", "Submitted candidate"]));
  const head = await run(git.head(dir));
  const cli = Executable.make(resolve("node_modules/.bin/ocr"));
  const read = (selected?: RelativePath) =>
    run(
      readReviewChanges(git, dir, base, 0, selected, {
        head,
        guidance: (paths) =>
          git.runner
            .run(
              cli,
              paths
                ? ["delegate", "rule", "--format", "json", "--", ...paths]
                : ["delegate", "preview", "--format", "json", "--from", base, "--to", head],
              dir,
              { GIT_OPTIONAL_LOCKS: "0", OCR_NO_UPDATE: "1" },
            )
            .pipe(Effect.map((value) => JSON.parse(value))),
      }),
    );
  const index = join(dir, ".git/index");
  const prior = await readFile(index);
  const page = await read();
  assert.deepEqual(page.changes.map((f) => f.path).sort(), [
    "-fresh.ts",
    "README.md",
    "committed.ts",
    "mixed.ts",
  ]);
  assert.match(page.changes.find((f) => f.path === "mixed.ts")!.patch!, /\+final/);
  assert.doesNotMatch(page.changes.find((f) => f.path === "mixed.ts")!.patch!, /staged|committed/);
  assert.ok(page.changes.find((f) => f.path === "README.md")!.excluded);
  assert.deepEqual(page.rules.flatMap((g) => g.files).sort(), [
    "-fresh.ts",
    "committed.ts",
    "mixed.ts",
  ]);
  assert.match(
    (await read(RelativePath.make("README.md"))).changes[0]!.patch!,
    /accepted documentation/,
  );
  await assert.rejects(read(RelativePath.make("restored.ts")), /current net change inventory/);
  assert.deepEqual(await readFile(index), prior);
});
