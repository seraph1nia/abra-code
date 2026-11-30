import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { SessionId } from "@abracode/contracts/identities";
import { workerBrowserDirectory } from "@abracode/contracts/workflow/worker-report";
import { git, temporaryGit, candidateBundle } from "../../src/sandbox-git.ts";
import { capturePlan } from "../../src/plan-transfer.ts";
import { ChangeName } from "@abracode/contracts/identities";
import { readOwned } from "../../src/worker-file.ts";

test("session screenshots stay readable outside planning and candidate content without ignore rules", async (t) => {
  const assignment = {
    session_id: SessionId.make("ses_" + randomUUID()),
    browser_layout: "external-v1" as const,
  };
  const screenshots = workerBrowserDirectory(assignment);
  t.onTestFinished(() => rm(screenshots, { recursive: true, force: true }));
  await mkdir(screenshots, { recursive: true });
  await writeFile(join(screenshots, "screen.png"), "Fixture screenshot");
  assert.equal((await readOwned(screenshots, "screen.png", 1024)).toString(), "Fixture screenshot");
  await symlink("screen.png", join(screenshots, "alias.png"));
  await assert.rejects(readOwned(screenshots, "alias.png", 1024), /inside its assigned directory/);
  await assert.rejects(readOwned(screenshots, "../another/screen.png", 1024));
  await temporaryGit(async (root) => {
    await git(root, "init", "-q");
    await writeFile(join(root, "README.md"), "Fixture\n");
    await git(root, "add", ".");
    await git(
      root,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@localhost",
      "commit",
      "-qm",
      "Base",
    );
    const base = await git(root, "rev-parse", "HEAD");
    const tree = await git(root, "rev-parse", "HEAD^{tree}");
    assert.equal(await git(root, "status", "--porcelain"), "");
    await mkdir(join(root, "openspec/changes/example"), { recursive: true });
    await writeFile(join(root, "openspec/changes/example/tasks.md"), "- [ ] Work\n");
    assert.notEqual((await capturePlan(root, tree, ChangeName.make("example"))).after, tree);
    await writeFile(join(root, "README.md"), "Implementation\n");
    await assert.rejects(
      capturePlan(root, tree, ChangeName.make("example")),
      /outside the assigned planning artifacts/,
    );
    const candidate = await candidateBundle(root, base);
    assert.equal(
      await git(root, "ls-tree", "-r", "--name-only", candidate.head),
      "README.md\nopenspec/changes/example/tasks.md",
    );
    await symlink(join(root, "README.md"), join(screenshots, "escape"));
    await assert.rejects(readOwned(screenshots, "escape", 1024), /inside its assigned directory/);
    assert.equal(
      (await readOwned(screenshots, "screen.png", 1024)).toString(),
      "Fixture screenshot",
    );
  });
  assert.equal(
    workerBrowserDirectory({ session_id: assignment.session_id }),
    "/workspace/.abracode/browser/" + assignment.session_id,
  );
  const other = workerBrowserDirectory({
    ...assignment,
    session_id: SessionId.make("ses_another"),
  });
  assert.notEqual(other, screenshots);
});

test("browser session components cannot introduce path separators or permission glob patterns", async () => {
  const { dirname, basename } = await import("node:path");
  const paths = new Set<string>();
  for (const session of [
    "*",
    "a*b",
    "!(other)",
    "?",
    "[a]",
    "{a,b}",
    "../sibling",
    "/absolute",
    "%2e%2e",
    "\\",
    "\0",
  ]) {
    const path = workerBrowserDirectory({
      session_id: SessionId.make("ses_" + session),
      browser_layout: "external-v1",
    });
    assert.equal(dirname(path), "/tmp/abracode-browser");
    assert.ok(
      !["!", "*", "?", "[", "]", "(", ")", "{", "}"].some((character) =>
        basename(path).includes(character),
      ),
    );
    assert.ok(!path.includes("\0"));
    assert.throws(
      () => workerBrowserDirectory({ session_id: SessionId.make("ses_" + session) }),
      /preserve original evidence/,
    );
    assert.ok(!paths.has(path));
    paths.add(path);
  }
});
