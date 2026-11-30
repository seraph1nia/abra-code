import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { access, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import * as Id from "@abracode/contracts/identities";
import { run } from "../effects.ts";
import { ProcessRunner } from "../../src/process.ts";

async function instructionFiles(root: string) {
  const files = new Map<string, string>();
  for (const directory of [".agents", ".opencode", "packages/agents/assets", "openspec"]) {
    for (const entry of await readdir(join(root, directory), {
      recursive: true,
      withFileTypes: true,
    })) {
      if (!entry.isFile()) continue;
      const path = join(entry.parentPath, entry.name);
      files.set(path.slice(root.length + 1), await readFile(path, "utf8"));
    }
  }
  return [...files].sort(([a], [b]) => a.localeCompare(b));
}

test("OpenSpec 2 refresh is idempotent and preserves all project-owned guidance", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "abracode-openspec2-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const project = join(root, "project");
  await mkdir(join(project, "openspec"), { recursive: true });
  await mkdir(join(project, ".opencode"));
  await writeFile(
    join(project, ".opencode/local-fixture.md"),
    "Unrelated native project guidance.\n",
  );
  await cp(resolve(".agents"), join(project, ".agents"), { recursive: true });
  await cp(resolve("packages/agents/assets"), join(project, "packages/agents/assets"), {
    recursive: true,
  });
  await cp(resolve("openspec/config.yaml"), join(project, "openspec/config.yaml"));
  await cp(resolve("openspec/schemas"), join(project, "openspec/schemas"), { recursive: true });
  await mkdir(join(project, "openspec/changes/existing-detailed"), { recursive: true });
  await writeFile(
    join(project, "openspec/changes/existing-detailed/.openspec.yaml"),
    "schema: spec-driven\ncreated: 2026-11-15\n",
  );
  await mkdir(join(project, ".agents/skills/local-fixture"));
  await writeFile(
    join(project, ".agents/skills/local-fixture/SKILL.md"),
    "Local guidance stays local.\n",
  );
  await mkdir(join(root, "config/openspec"), { recursive: true });
  await writeFile(join(root, "config/openspec/config.json"), JSON.stringify({ profile: "core" }));
  const expected = await instructionFiles(project);
  const generated = expected.filter(([, body]) => /^  generatedBy: "2\.0\.0"$/m.test(body));
  assert.equal(generated.length, 6);
  for (const [path, body] of generated)
    await writeFile(
      join(project, path),
      body.replace(/^  generatedBy:.*$/m, '  generatedBy: "0.0.0"'),
    );
  const runner = new ProcessRunner();
  for (let attempt = 0; attempt < 2; attempt++) {
    await run(
      runner.run(
        Id.Executable.make(resolve("node_modules/.bin/openspec")),
        ["update"],
        Id.AbsolutePath.make(project),
        {
          XDG_CONFIG_HOME: join(root, "config"),
          XDG_DATA_HOME: join(root, "data"),
          OPENSPEC_TELEMETRY: "0",
          OPENSPEC_NO_UPDATE_CHECK: "1",
        },
      ),
    );
    assert.deepEqual(
      await instructionFiles(project),
      expected,
      `refresh ${attempt + 1} changed generated skills, local guidance, or role profiles`,
    );
    await assert.rejects(access(join(project, ".opencode/skills")), /ENOENT/);
    await assert.rejects(access(join(project, ".opencode/commands")), /ENOENT/);
  }
});
