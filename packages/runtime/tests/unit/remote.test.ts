import * as Id from "@abracode/contracts/identities";
import { run } from "../effects.ts";
import { Effect } from "effect";
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture, repo } from "../fixtures.ts";
import { remoteIdentity, RepositorySources } from "../../src/git/source.ts";
import { Git } from "../../src/git/repository.ts";

async function managed(f: import("effect").Effect.Success<typeof fixture>, missing = false) {
  const upstream = await run(repo(f.root, "upstream"));
  await writeFile(join(upstream, "AGENTS.md"), "Keep upstream instructions.\n");
  await mkdir(join(upstream, ".agents/skills/custom"), { recursive: true });
  await writeFile(join(upstream, ".agents/skills/custom/SKILL.md"), "Existing skill.\n");
  await writeFile(join(upstream, "package.json"), JSON.stringify({ scripts: { test: "true" } }));
  if (missing) await run(f.git.run(Id.AbsolutePath.make(upstream), ["rm", "openspec/config.yaml"]));
  await run(f.git.run(Id.AbsolutePath.make(upstream), ["add", "."]));
  await run(f.git.run(Id.AbsolutePath.make(upstream), ["commit", "-m", "Project configuration"]));
  await run(f.git.run(Id.AbsolutePath.make(upstream), ["push", "origin", "main"]));
  const report = await run(
    f.onboarding.register({
      id: Id.RepositoryId.make("remote"),
      remote: Id.GitRemote.make(`${upstream}.git`),
      max_workers: 2,
    }),
  );
  await run(f.git.run(report.project.path, ["config", "user.email", "fixture@example.invalid"]));
  await run(f.git.run(report.project.path, ["config", "user.name", "Fixture"]));
  return { upstream, ...report };
}
test("remote identity deduplicates GitHub HTTPS/SSH URLs and rejects embedded credentials", () => {
  const identity = remoteIdentity(
    Id.GitRemote.make("https://github.com/Seraph1nia/agent-plugins.git/"),
  );
  assert.equal(
    identity,
    remoteIdentity(Id.GitRemote.make("git@github.com:seraph1nia/agent-plugins.git")),
  );
  assert.equal(
    identity,
    remoteIdentity(Id.GitRemote.make("ssh://git@github.com/seraph1nia/agent-plugins")),
  );
  assert.throws(
    () => remoteIdentity(Id.GitRemote.make("https://secret@github.com/a/b")),
    /credentials/,
  );
  assert.throws(() => remoteIdentity(Id.GitRemote.make("ext::anything")), /transport|Invalid/);
  assert.equal(
    remoteIdentity(
      Id.GitRemote.make("../upstream.git"),
      Id.AbsolutePath.make("/tmp/checkouts/repo"),
    ),
    "/tmp/checkouts/upstream.git",
  );
  assert.equal(
    remoteIdentity(Id.GitRemote.make("https://[::1]/owner/repo.git")),
    "[::1]/owner/repo",
  );
});
test("URL-only onboarding discovers remote HEAD and inspects its committed instructions and check proposals", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const { upstream, project, inspection } = await managed(f);
  assert.equal(project.managed, true);
  assert.equal(project.branch_policy, "default");
  assert.equal(project.target_branch, "main");
  assert.notEqual(project.path, upstream);
  assert.equal(project.inspected_commit, await run(f.git.head(Id.AbsolutePath.make(upstream))));
  assert.equal(inspection.agents_md_content, "Keep upstream instructions.");
  assert.deepEqual(inspection.skills, ["custom"]);
  assert.deepEqual(project.verification, [["npm", "run", "test"]]);
  await assert.rejects(
    run(f.onboarding.register({ id: Id.RepositoryId.make("duplicate"), remote: project.remote })),
    /already registered/,
  );
  await assert.rejects(
    run(
      f.onboarding.register({
        id: Id.RepositoryId.make("remote"),
        remote: (await run(f.records.project(Id.RepositoryId.make("api"))))!.remote,
      }),
    ),
    /rebound/,
  );
  const settings = await run(
    f.onboarding.register({
      id: Id.RepositoryId.make("remote"),
      verification: [[process.execPath, "-e", "process.exit(0)"]],
    }),
  );
  assert.equal(settings.project.max_workers, 2);
  assert.equal(settings.project.path, project.path);
});
test("a complete interrupted clone is adopted and an ambiguous partial directory is retained", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const upstream = await run(repo(f.root, "clone-upstream"));
  const directory = join(f.config.repository_root, "recover");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "clone.json"), JSON.stringify({ remote: `${upstream}.git` }));
  await run(f.git.run(Id.AbsolutePath.make(directory), ["clone", `${upstream}.git`, "pending"]));
  const sources = new RepositorySources(f.git, f.config.repository_root);
  assert.equal(
    (
      await run(
        sources.clone(Id.RepositoryId.make("recover"), Id.GitRemote.make(`${upstream}.git`)),
      )
    ).path,
    join(directory, "checkout"),
  );
  const partial = join(f.config.repository_root, "ambiguous", "pending");
  await mkdir(partial, { recursive: true });
  await writeFile(join(partial, "keep.txt"), "keep");
  await assert.rejects(
    run(sources.clone(Id.RepositoryId.make("ambiguous"), Id.GitRemote.make(`${upstream}.git`))),
    /Unowned partial/,
  );
  assert.equal(await readFile(join(partial, "keep.txt"), "utf8"), "keep");
});

test("base retains only decoded SHA-1 and SHA-256 fetch results", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const project = (await run(f.records.project(Id.RepositoryId.make("api"))))!;
  let oid = "invalid";
  const refs: string[] = [];
  const sources = new RepositorySources(
    new Git({
      run: (_bin, args) => {
        if (args.includes("update-ref")) refs.push(args.at(-1)!);
        return Effect.succeed(args.includes("rev-parse") ? oid : "");
      },
    }),
    f.config.repository_root,
  );
  const base = () =>
    sources.base(
      { ...project, branch_policy: "fixed", target_branch: Id.BranchName.make("main") },
      Id.ExecutionId.make("base-test"),
    );
  assert.equal((await run(Effect.flip(base()))).code, "INVALID_DATA");
  assert.deepEqual([...refs], []);
  for (const length of [40, 64]) {
    oid = "a".repeat(length);
    assert.equal((await run(base())).commit, oid);
  }
  assert.deepEqual(refs, ["a".repeat(40), "a".repeat(64)]);
});
