import assert from "node:assert/strict";
import { access, cp, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "vite-plus/test";
import { launchReportBrowser } from "@abracode/report-renderer/browser";
import { rendererSegments } from "@abracode/report-renderer/renderer-cache";
import { AbsolutePath, RequestId } from "@abracode/contracts/identities";
import { canonicalJson } from "@abracode/contracts/canonical-json";
import { prepareRenderer } from "../../src/reporting/renderer-preparation.ts";
import { ProcessRunner } from "../../src/process.ts";
import { command, installationRoot, installSource } from "../e2e/install.ts";
import { run } from "../effects.ts";
import { reportDocument } from "../helpers/report-document.ts";

test(
  "a fresh installation imports a digest-verified renderer and exports two saved reports offline",
  { timeout: 180000 },
  async (t) => {
    const root = await installationRoot("abra-renderer-portable-");
    t.onTestFinished(() => rm(root, { force: true, recursive: true }));
    const build = AbsolutePath.make(join(root, "build"));
    const home = join(root, "installation");
    const shipment = join(root, "bundle");
    const moved = join(root, "relocated");
    await Promise.all([mkdir(build), mkdir(home), mkdir(moved)]);
    await installSource(build, { buildWeb: false });
    const prepared = await run(prepareRenderer(build, new ProcessRunner()));
    await cp(prepared.directory, shipment, { recursive: true, errorOnExist: true, force: false });
    await rm(build, { recursive: true });
    await assert.rejects(access(build), { code: "ENOENT" });

    await installSource(home, { buildWeb: false });
    await rm(join(home, "apps/report"), { recursive: true });
    await rm(join(home, "node_modules/.bin/vp"), { force: true });
    const store = join(home, "node_modules/.pnpm");
    for (const entry of (await readdir(store)).filter((name) => name.startsWith("vite-plus@")))
      await rm(join(store, entry), { recursive: true });
    const cli = (...args: string[]) =>
      command(
        join(home, "node_modules/.bin/tsx"),
        [join(home, "scripts/cli.ts"), "report", ...args],
        { cwd: home, timeout: 45000 },
      );
    const original = reportDocument();
    const saved = [
      original,
      { ...original, document_id: RequestId.make("second-export"), title: "Second frozen report" },
    ];
    for (const [index, document] of saved.entries())
      await writeFile(join(home, `saved-${index}.json`), canonicalJson(document));
    await assert.rejects(
      cli("export", "saved-0.json", "absent.html"),
      /portable renderer must be installed/,
    );
    const installed = await cli("install", shipment);
    assert.ok(installed.stdout.includes(prepared.fingerprint));
    await rm(shipment, { recursive: true });
    const browser = await launchReportBrowser();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ offline: true });
    const requests: string[] = [];
    page.on("request", (request) => {
      if (/^https?:/.test(request.url())) requests.push(request.url());
    });
    for (const [index, document] of saved.entries()) {
      const input = `saved-${index}.json`;
      const html = `output-${index}.html`;
      await cli("export", input, html);
      const relocated = join(moved, html);
      await rename(join(home, html), relocated);
      await page.goto(pathToFileURL(relocated).href);
      await page.getByRole("heading", { name: document.title, exact: true }).waitFor();
      await page.locator('[data-diagram-state="ready"] svg').first().waitFor();
      await page.getByText("Third-party notices", { exact: true }).click();
      assert.ok(
        (await page
          .locator("details:has(summary:text-is('Third-party notices')) pre")
          .textContent())!.length > 100,
      );
      assert.equal(await readFile(join(home, input), "utf8"), canonicalJson(document));
    }
    assert.deepEqual(requests, []);
    const host = join(home, ...rendererSegments, prepared.fingerprint, "diagram-host.cjs");
    await writeFile(host, "tampered installed bundle");
    await assert.rejects(cli("export", "saved-0.json", "damaged.html"), /digest/);
    await assert.rejects(access(join(home, "damaged.html")), { code: "ENOENT" });
    assert.equal(await readFile(join(home, "saved-0.json"), "utf8"), canonicalJson(original));
    await page.goto(pathToFileURL(join(moved, "output-0.html")).href);
    await page.getByRole("heading", { name: original.title, exact: true }).waitFor();
  },
);
