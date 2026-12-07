import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Effect } from "effect";
import { AbsolutePath } from "@abracode/contracts/identities";
import { evidence, rendererSegments } from "@abracode/report-renderer/renderer-cache";
import { CrewError } from "../../src/domain.ts";
import { installRenderer, prepareRenderer } from "../../src/reporting/renderer-preparation.ts";
import { acquireRenderer } from "../../src/reporting/renderer-shell.ts";
import { ReactDocumentRenderer, validateDocumentHTML } from "../../src/reporting/report-export.ts";
import { reportDocument } from "../helpers/report-document.ts";
import { run } from "../effects.ts";

test("renderer installation verifies asset identities and publishes only a complete bundle", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "abra-renderer-"));
  t.onTestFinished(() => rm(root, { force: true, recursive: true }));
  const home = AbsolutePath.make(join(root, "installation"));
  const source = join(root, "distribution");
  await Promise.all([mkdir(home), mkdir(source)]);
  const one =
    '<!doctype html><html><body><script id="abracode-license-notices" type="application/json">[]</script></body></html>';
  const files = { html: one, engine: "engine bytes", host: "host bytes" };
  const manifest = evidence(files);
  for (const [file, contents] of [
    ["index.html", files.html],
    ["diagram-engine.js", files.engine],
    ["diagram-host.cjs", files.host],
    ["manifest.json", JSON.stringify(manifest)],
  ] as const)
    await writeFile(join(source, file), contents);

  await assert.rejects(run(acquireRenderer(home)), { code: "REPORT_SHELL" });
  const result = await run(installRenderer(home, source));
  assert.equal(result.fingerprint, manifest.fingerprint);
  assert.equal((await run(acquireRenderer(home))).fingerprint, manifest.fingerprint);
  const old = await run(new ReactDocumentRenderer(home).acquire);
  const captured = reportDocument();
  const document = {
    ...captured,
    data: { ...captured.data, evidence: { ...captured.data.evidence!, diagrams: [] } },
  };
  const output = await run(old.render(document));
  validateDocumentHTML(output, document);
  const atLimit = output + " ".repeat(8 * 1024 * 1024 - Buffer.byteLength(output));
  validateDocumentHTML(atLimit, document);
  assert.throws(() => validateDocumentHTML(atLimit + " ", document), /oversized HTML/);

  await assert.rejects(
    run(
      prepareRenderer(home, {
        run: () => Effect.fail(new CrewError("PREP_INTERRUPTED", "Compiler interrupted")),
      }),
    ),
    { code: "PREP_INTERRUPTED" },
  );
  assert.deepEqual(await readdir(join(home, ".abracode/reports/.scratch")), []);
  assert.equal((await run(acquireRenderer(home))).fingerprint, manifest.fingerprint);

  const engineName = join(source, "diagram-engine.js");
  await rename(engineName, engineName + ".original");
  await symlink(engineName + ".original", engineName);
  await assert.rejects(run(installRenderer(home, source)));
  await rm(engineName);
  await rename(engineName + ".original", engineName);
  await writeFile(engineName, "replaced engine");
  await assert.rejects(run(installRenderer(home, source)), /digest/);
  const changed = evidence({ ...files, engine: "replaced engine" });
  await writeFile(join(source, "manifest.json"), JSON.stringify(changed));
  assert.equal((await run(installRenderer(home, source))).fingerprint, changed.fingerprint);
  await rm(source, { recursive: true });
  assert.equal((await run(acquireRenderer(home))).fingerprint, changed.fingerprint);
  assert.equal(await run(old.render(document)), output);
  const installed = join(home, ...rendererSegments, changed.fingerprint, "diagram-host.cjs");
  await writeFile(installed, "corrupt");
  await assert.rejects(run(acquireRenderer(home)), /digest/);
  assert.equal(await readFile(installed, "utf8"), "corrupt");
});
