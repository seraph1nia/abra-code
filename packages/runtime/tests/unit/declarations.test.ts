import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture } from "../fixtures.ts";
import { run } from "../effects.ts";
import { resolveConfig } from "../../src/config/load.ts";
import { saveDeclaration } from "../../src/config/declarations.ts";
import * as Id from "@abracode/contracts/identities";

test("declarations preserve comments, support absent lists and serialize concurrent updates", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const path = join(f.root, "abracode.yaml");
  await writeFile(
    path,
    "# retain this comment\nversion: 1\nmodels: {default: {providerID: fixture, id: fixture}}\n",
  );
  await Promise.all(
    ["one", "two"].map((id) =>
      run(
        saveDeclaration(
          f.config,
          {
            id: Id.RepositoryId.make(id),
            remote: Id.GitRemote.make(`https://github.com/example/${id}`),
          },
          f.locks,
        ),
      ),
    ),
  );
  const content = await readFile(path, "utf8");
  assert.match(content, /# retain this comment/);
  const config = await run(resolveConfig(f.root, path, content));
  assert.deepEqual(config.repositories.map((p) => p.id).sort(), ["one", "two"]);
});

test("configuration conflicts and interrupted writes preserve the personal document and runtime", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const { configurationFiles } = await import("../../src/config/declarations.ts");
  const { Effect } = await import("effect");
  const { CrewError } = await import("../../src/domain.ts");
  const { readdir } = await import("node:fs/promises");
  const before = await readFile(f.config.config_path, "utf8");
  const input = {
    id: Id.RepositoryId.make("conflict"),
    remote: Id.GitRemote.make("https://github.com/example/conflict"),
  };
  const edited = before + "# independent user edit\n";
  await assert.rejects(
    run(
      saveDeclaration(f.config, input, f.locks, {
        ...configurationFiles,
        writeFile: (...args) =>
          configurationFiles
            .writeFile(...args)
            .pipe(Effect.andThen(configurationFiles.writeFile(f.config.config_path, edited))),
      }),
    ),
    /Configuration changed/,
  );
  assert.equal(await readFile(f.config.config_path, "utf8"), edited);
  await assert.rejects(
    run(
      saveDeclaration(f.config, input, f.locks, {
        ...configurationFiles,
        writeFile: (...args) =>
          configurationFiles
            .writeFile(...args)
            .pipe(Effect.andThen(Effect.fail(new CrewError("WRITE", "Interrupted write")))),
      }),
    ),
    /Interrupted write/,
  );
  assert.equal(await readFile(f.config.config_path, "utf8"), edited);
  await assert.rejects(
    run(
      saveDeclaration(f.config, input, f.locks, {
        ...configurationFiles,
        writeFile: () => Effect.fail(new CrewError("WRITE", "Permission denied")),
      }),
    ),
    /Permission denied/,
  );
  assert.equal(
    (await readdir(f.root)).some((p) => p.endsWith(".tmp")),
    false,
  );
  assert.equal(
    (await run(f.records.projects)).some((p) => p.id === "conflict"),
    false,
  );
});
