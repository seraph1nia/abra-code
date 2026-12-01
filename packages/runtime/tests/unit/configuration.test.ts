import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveConfig, loadConfig } from "../../src/config/load.ts";
import { presentConfig } from "../../src/config/presentation.ts";
import { hostConfiguration } from "../../src/config/host.ts";
import { run } from "../effects.ts";
const base = "version: 1\nmodels:\n  default: { providerID: example, id: basic, variant: high }\n";

test("definition selection defaults by role and stays independent from the native override during offline inspection", async () => {
  const config = await run(
    resolveConfig(
      "/installation",
      "/installation/abracode.yaml",
      base + "workers:\n  apply: {definition: specialist, agent: external}\n",
    ),
  );
  assert.equal(config.workers.apply?.definition, "specialist");
  assert.equal(config.workers.apply?.agent, "external");
  assert.equal(config.workers.review?.definition, "review");
  assert.equal(config.workers.review?.agent, undefined);
  await assert.rejects(
    run(
      resolveConfig(
        "/installation",
        "/installation/abracode.yaml",
        base + "workers:\n  apply: {definition: 'invalid identity'}\n",
      ),
    ),
  );
});

test("offline authored configuration rejects the removed direct backend", async () => {
  await assert.rejects(
    run(
      resolveConfig(
        "/installation",
        "/installation/abracode.yaml",
        base +
          "repositories: [{id: api, path: /repo, coding_execution: {mode: substrate, state_directory: /private/sandbox, template: worker-" +
          "a".repeat(48) +
          "}}]",
      ),
    ),
  );
});

test("AX declarations validate offline and identify their selected backend without touching installation state", async (t) => {
  const home = await mkdtemp(join(tmpdir(), "abra-ax-config-"));
  t.onTestFinished(() => rm(home, { recursive: true, force: true }));
  const declaration = {
    mode: "ax",
    state_directory: join(home, "unavailable-installation"),
    installation_uid: "c5c6e8ed-f14b-4830-9891-b8934797b5ca",
    atespace: "abra",
    workspace: "abra-workspace-v1",
    gateway: "abra-model-v1",
    access_boundary: "isolated-installation",
    ax_port: 18446,
    preview_port: 3000,
  };
  const load = (environment: object) =>
    run(
      resolveConfig(
        home,
        join(home, "abracode.yaml"),
        base +
          "repositories:\n  - id: api\n    path: /repo\n    coding_execution: " +
          JSON.stringify(environment) +
          "\n",
      ),
    );
  const config = await load(declaration);
  assert.equal(presentConfig(config).repositories[0].coding_execution, "ax");
  assert.deepEqual(config.repositories[0].coding_execution, declaration);
  assert.deepEqual(await readdir(home), []);
  for (const invalid of [
    { profile: "volumes" },
    { atespace: "../another-space" },
    { workspace: "" },
    { access_boundary: "shared" },
    { ax_port: 65536 },
    { ax_port: 18443 },
    { api_port: 18446 },
    { installation_uid: "not-an-installation-uid" },
    ...[80, 4096, 8099].map((preview_port) => ({ preview_port })),
  ])
    await assert.rejects(load({ ...declaration, ...invalid }));
  await assert.rejects(load({ ...declaration, profile: "rootfs" }));
  assert.deepEqual(await readdir(home), []);
});

test("model overrides replace the whole selection without inheriting another model's variant", async () => {
  const config = await run(
    resolveConfig(
      "/installation",
      "/installation/abracode.yaml",
      base + "  overrides:\n    apply: { providerID: other, id: implementer }\n",
    ),
  );
  assert.equal(config.workers.apply?.model?.id, "implementer");
  assert.equal(config.workers.apply?.model?.variant, undefined);
  assert.equal(config.workers.review?.model?.variant, "high");
  assert.equal(config.supervisor_model.id, "basic");
  assert.equal(config.work_database, "/installation/.abracode/work.sqlite");
  assert.equal(presentConfig(config).models.apply.source, "models.overrides.apply");
  const host = hostConfiguration(config);
  assert.equal(host.default_agent, "abra");
  assert.ok(!("agent" in host), "native registration owns instructions and profile fields");
});

test("configuration rejects typos, duplicate keys, missing models, unknown versions and duplicate identities", async () => {
  for (const value of [
    "",
    "version: 1\n",
    base + "mxa_workers: 2\n",
    base + "max_workers: 2\nmax_workers: 3\n",
    base.replace("version: 1", "version: 2"),
    base + "models: {}\n",
    base + "models: { default: {providerID: x, id: y, effort: invented}}\n",
    base +
      "repositories:\n  - {id: a, remote: 'https://github.com/a/b.git'}\n  - {id: b, remote: 'git@github.com:a/b'}\n",
  ]) {
    await assert.rejects(run(resolveConfig("/installation", "/installation/abracode.yaml", value)));
  }
});

test("static configuration reads leave a fresh home untouched and never adopt legacy config", async (t) => {
  const home = await mkdtemp(join(tmpdir(), "abracode-config-"));
  t.onTestFinished(() => rm(home, { recursive: true, force: true }));
  await writeFile(join(home, "projects.yaml"), "max_workers: 5\n");
  await assert.rejects(run(loadConfig(home)), /Copy abracode.example/);
  await writeFile(join(home, "abracode.yaml"), base);
  const config = await run(loadConfig(home));
  assert.equal(config.max_workers, 2);
  assert.deepEqual((await readdir(home)).sort(), ["abracode.yaml", "projects.yaml"]);
});

test("tracked example, isolated ignore rules and generated host files share the naming contract", async (t) => {
  const { readFile, mkdir, copyFile, symlink } = await import("node:fs/promises");
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const command = promisify(execFile);
  const { generateHostConfiguration } = await import("../../src/config/host.ts");
  const example = await readFile("abracode.example.yaml", "utf8");
  const root = await mkdtemp(join(tmpdir(), "abracode-files-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  await command("git", ["init", root]);
  await copyFile(".gitignore", join(root, ".gitignore"));
  const paths = [
    "abracode.yaml",
    "abracode.yaml.fixture.tmp",
    ".abracode/config/opencode/opencode.json",
    "projects.yaml",
    ".opencrew/sentinel",
    "abracode.example.yaml",
    "abracode.schema.json",
    "src/source.sqlite",
    "nested/abracode.yaml",
  ];
  for (const path of paths) {
    await mkdir(join(root, path, ".."), { recursive: true });
    await writeFile(join(root, path), "");
  }
  const ignored = (await command("git", ["check-ignore", ...paths], { cwd: root })).stdout
    .trim()
    .split("\n");
  assert.deepEqual(ignored, paths.slice(0, 5));
  for (const name of ["first", "second"]) {
    const home = join(root, name);
    await mkdir(home);
    const config = await run(resolveConfig(home, join(home, "abracode.yaml"), example));
    const generated = await run(generateHostConfiguration(config));
    const host = JSON.parse(await readFile(generated, "utf8"));
    assert.equal(host.default_agent, "abra");
    assert.deepEqual(host.plugins, [join(home, ".opencode/plugins/abracode")]);
    assert.ok(!("agent" in host), "bootstrap does not duplicate native instructions");
    await mkdir(join(home, ".opencrew"));
    const { assertFreshPaths } = await import("../../src/config/host.ts");
    await mkdir(join(home, ".opencrew/state"));
    await symlink(join(home, ".opencrew/state"), join(home, ".abracode/state"));
    await assert.rejects(run(assertFreshPaths(config)), /starts fresh/);
    await assert.rejects(run(generateHostConfiguration(config)), /starts fresh/);

    await assert.rejects(
      run(
        generateHostConfiguration({
          ...config,
          work_database: join(home, ".opencrew/work.sqlite") as typeof config.work_database,
        }),
      ),
      /starts fresh/,
    );
  }
});

test("supervision postures compose scheduling without granting execution policy", async () => {
  for (const [mode, scheduling] of [
    ["manual", false],
    ["attended-automatic", true],
    ["unattended", true],
  ] as const) {
    const config = await run(
      resolveConfig(
        "/installation",
        "/installation/abracode.yaml",
        base + `supervision_mode: ${mode}\n`,
      ),
    );
    assert.equal(config.auto_schedule, scheduling);
    assert.equal(presentConfig(config).supervision.optional_repairs, mode !== "manual");
    assert.equal(config.repositories.length, 0);
    assert.equal(
      presentConfig(config).supervision.budgets,
      "Existing per-execution diagnostic/repair budgets; mode grants none",
    );
    await assert.rejects(
      run(
        resolveConfig(
          "/installation",
          "/installation/abracode.yaml",
          base + `supervision_mode: ${mode}\nauto_schedule: ${!scheduling}\n`,
        ),
      ),
      /conflicts/,
    );
    assert.equal(
      (
        await run(
          resolveConfig(
            "/installation",
            "/installation/abracode.yaml",
            base + `supervision_mode: ${mode}\nauto_schedule: ${scheduling}\n`,
          ),
        )
      ).auto_schedule,
      scheduling,
    );
  }
  assert.equal(
    (await run(resolveConfig("/installation", "/installation/abracode.yaml", base)))
      .supervision_mode,
    undefined,
  );
  assert.equal(
    (
      await run(
        resolveConfig(
          "/installation",
          "/installation/abracode.yaml",
          base + "auto_schedule: true\n",
        ),
      )
    ).auto_schedule,
    true,
  );
});

test("Memos credentials stay out of offline settings and process environments with zero projects", async (t) => {
  const { memosConnection } = await import("../../src/config/memos.ts");
  const { Redacted } = await import("effect");
  const { execFileSync } = await import("node:child_process");
  const root = await mkdtemp(join(tmpdir(), "abra-memos-config-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const path = join(root, "abracode.yaml");
  const tokenFile = join(root, "credential");
  const legacy = await run(resolveConfig(root, path, base));
  await assert.rejects(run(memosConnection(legacy)), /Configure a Memos notebook/);
  const settings =
    base + `memos: {instance: https://notes.example.test/, token_file: ${tokenFile}}\n`;
  const config = await run(resolveConfig(root, path, settings));
  assert.deepEqual(config.repositories, []);
  await assert.rejects(run(memosConnection(config)), /token file/);
  const token = "pat-test-only-private-7a40";
  await writeFile(tokenFile, token + "\n", { mode: 0o600 });
  const yaml = (fields: string) =>
    base + `memos: {instance: https://notes.example.test/, ${fields}}\n`;
  const inline = await run(resolveConfig(root, path, yaml(`token: ${token}`)));
  for (const configured of [config, inline]) {
    const connection = await run(memosConnection(configured));
    assert.equal(connection.instance, "https://notes.example.test");
    assert.equal(Redacted.value(connection.token), token);
    assert.equal(presentConfig(configured).memos.configured, true);
    assert.ok(
      !JSON.stringify([
        configured,
        connection,
        presentConfig(configured),
        hostConfiguration(configured),
      ]).includes(token),
    );
  }
  for (const invalid of [
    "token: ''",
    `token: '${token} invalid'`,
    `token: ${token}, token_file: ${tokenFile}`,
  ]) {
    await assert.rejects(
      run(resolveConfig(root, path, yaml(invalid))),
      (error: Error) => error.message.includes("memos") && !error.message.includes(token),
    );
  }
  assert.equal(
    execFileSync(process.execPath, [
      "-e",
      "process.stdout.write(JSON.stringify(process.env))",
    ]).includes(token),
    false,
  );
  for (const origin of [
    "https://u:p@notes.test",
    "https://notes.test/?secret=abc",
    "file:///tmp/token",
  ]) {
    await assert.rejects(
      run(resolveConfig(root, path, settings.replace("https://notes.example.test/", origin))),
    );
  }
});

test("retained AX and Substrate declarations preserve legacy custody without selecting a live backend", async () => {
  const { Schema } = await import("effect");
  const { RetainedCodingEnvironment, CodingEnvironment } =
    await import("../../src/config/contracts.ts");
  const { Ax } = await import("../../src/sandbox/ax.ts");
  const old = {
    mode: "substrate",
    state_directory: "/fixture",
    template: "worker-" + "a".repeat(48),
  };
  for (const value of [
    old,
    {
      ...old,
      mode: "ax",
      installation_uid: "00000000-0000-4000-8000-000000000001",
      atespace: "abra",
      workspace: "workspace-v1",
      gateway: "gateway-v1",
      access_boundary: "isolated-installation",
      profile: "memory",
      ax_port: 18446,
    },
  ]) {
    const retained = Schema.decodeUnknownSync(RetainedCodingEnvironment)(value);
    assert.deepEqual(retained, value);
    assert.throws(() =>
      Schema.decodeUnknownSync(CodingEnvironment, { onExcessProperty: "error" })(value),
    );
    assert.throws(() => new Ax(retained), /prior runtime version/);
  }
});
