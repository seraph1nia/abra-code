import { prepareRenderer } from "../../src/reporting/renderer-preparation.ts";
import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { readdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { Effect } from "effect";
import { candidateFingerprint } from "../../src/sandbox/objects.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { fixture } from "../fixtures.ts";
import { run } from "../effects.ts";
import { ProcessRunner, type Runner } from "../../src/process.ts";
import { ReactDocumentRenderer } from "../../src/reporting/report-export.ts";
import { ReportExports } from "../../src/reporting/report-exports.ts";
import { Reports } from "../../src/reporting/reports.ts";
import * as Id from "@abracode/contracts/identities";
import { launchReportBrowser } from "@abracode/report-renderer/browser";
import { installSource } from "../e2e/install.ts";

test(
  "concurrent exports consume exact saved JSON and isolate trusted builds, caches and output",
  { timeout: 120000 },
  async (t) => {
    const f = await run(fixture);
    t.onTestFinished(() => run(f.close()));
    await installSource(f.config.home, { buildWeb: false });
    const parent = Id.SessionId.make("ses_concurrent-json"),
      issue = Id.IssueId.make("concurrent-report");
    f.seed.named(issue);
    const hostile =
      '</ScRiPt><script>globalThis.reportExecuted=true</script><img src="https://example.invalid/asset">';
    f.seed.db.prepare("UPDATE issues SET title = ? WHERE id = ?").run(hostile, issue);
    await run(f.controller.execution.recordSupervisor(parent));
    const previous = Id.Commit.make("a".repeat(40)),
      target = Id.Commit.make("b".repeat(40));
    const reviewSession = Id.SessionId.make("ses_independent_review");
    const { execution } = await retainedExecution({
      delivered_commit: target,
      finishing: {
        schema_version: 1,
        publication: {
          schema_version: 1,
          generation: 0,
          commit: target,
          at: Id.timestampAt(0),
          archived_tree: Id.GitTree.make("d".repeat(40)),
          operation_id: Id.OperationId.make("publish-replacement"),
          verification: candidateFingerprint(target),
          review: candidateFingerprint(target),
          review_session: reviewSession,
          destination: { kind: "correction", predecessor: previous },
        },
      },
      verification_receipt: {
        at: Id.timestampAt(0),
        commands: [["pnpm", "check"]],
        fingerprint: candidateFingerprint(previous),
      },
      review_receipt: {
        head: previous,
        session_id: reviewSession,
        passed: true,
        findings: "Passed on the original candidate.",
        fingerprint: candidateFingerprint(previous),
      },

      issue_id: issue,
      supervisor_session_id: parent,
      current_phase: "provisioning",
    });
    await run(f.records.create(execution));
    const reports = new Reports(f.config.home, f.records, f.locks, f.work, (...args) =>
      f.runtime.notify(...args),
    );
    const docs = await Promise.all(
      ["first-json", "second-json"].map((id) =>
        run(
          reports.generate(parent, issue, {
            request_id: Id.RequestId.make(id),
            diagrams: [{ title: "Saved flow", source: "flowchart LR\n A --> B" }],
          }),
        ),
      ),
    );
    // Advance the live receipts before export. The downloaded revision keeps its original evidence.
    const live = (await run(f.records.execution(issue)))!;
    await run(
      f.records.commitOwned(live, {
        verification_receipt: {
          ...live.verification_receipt!,
          fingerprint: candidateFingerprint(target),
        },
        review_receipt: {
          ...live.review_receipt!,
          head: target,
          fingerprint: candidateFingerprint(target),
          findings: "Replacement reviewed.",
        },
      }),
    );
    let active = 0,
      peak = 0;
    const applications: string[] = [];

    const native = new ProcessRunner();
    const runner: Runner = {
      run: (file, args, cwd, env, options) =>
        Effect.acquireUseRelease(
          Effect.sync(() => {
            active++;
            peak = Math.max(peak, active);
            if (file.endsWith("/vp") && args[0] === "build") applications.push(args[1]!);
            assert.equal(options?.deadline_ms, 45000);
            assert.equal(options?.max_output_bytes, 262144);
          }),
          () => native.run(file, args, cwd, env, options),
          () =>
            Effect.sync(() => {
              active--;
            }),
        ),
    };
    const renderer = new ReactDocumentRenderer(f.config.home),
      owner = new ReportExports(f.config.home, f.locks, renderer);
    await run(prepareRenderer(f.config.home, runner));
    const exported = await Promise.all(
      docs.map((doc) =>
        run(
          reports
            .readDocument(issue, doc.request.request_id, doc.artifact!.hash)
            .pipe(Effect.flatMap((a) => owner.create(a.json, a.hash))),
        ),
      ),
    );
    assert.equal(
      peak,
      1,
      "Application preparation is coordinated; diagram work is shared by the service owner",
    );
    assert.equal(applications.length, 1, "Distinct exports must reuse one application compilation");
    assert.notEqual(exported[0]!.document_hash, exported[1]!.document_hash);
    assert.ok((await readdir(join(f.config.home, ".abracode/reports"))).includes("exports"));
    const browser = await launchReportBrowser();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 375, height: 812 }, offline: true });
    const outer = join(f.root, "portable-frame.html"),
      escaped = exported[0]!.html
        .replaceAll("&", "&amp;")
        .replaceAll('"', "&quot;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
    await writeFile(
      outer,
      `<!doctype html><meta charset="UTF-8"><iframe title="Isolated report" sandbox="allow-scripts" style="width:100%;height:800px;border:0" srcdoc="${escaped}"></iframe>`,
    );
    await page.goto(pathToFileURL(outer).href);
    const report = page.frameLocator("iframe");
    await report.getByRole("heading", { name: hostile, exact: true }).first().waitFor();
    await report.getByText(/Implementation is provisioning/).waitFor();
    await report.getByText(/Verification · Passed on the predecessor/).waitFor();
    await report.getByText(/Independent Review · Passed on the predecessor/).waitFor();
    assert.equal(await report.getByText("Replacement reviewed.", { exact: false }).count(), 0);
    assert.equal(await report.locator("img").count(), 0);
    assert.equal(
      await report.locator('[data-diagram-state="ready"] .diagram-scroll svg').count(),
      docs[0]!.snapshot.diagrams?.length,
    );
    assert.equal(
      await page.frames()[1]!.evaluate(() => Reflect.get(globalThis, "reportExecuted")),
      undefined,
    );
  },
);
