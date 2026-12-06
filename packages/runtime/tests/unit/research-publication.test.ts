import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, readFile, writeFile, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { test } from "vite-plus/test";
import { Effect } from "effect";
import * as Id from "@abracode/contracts/identities";
import { Reports } from "../../src/reporting/reports.ts";
import { researchMarkdown } from "../../src/reporting/report-contracts.ts";
import { reportHash } from "../../src/reporting/report-build.ts";
import { CrewError } from "../../src/domain.ts";
import { scopeIdentity } from "../../src/work/scope.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { run } from "../effects.ts";
import { FileStore } from "../helpers/file-store.ts";

async function fixture(t: { onTestFinished: (f: () => Promise<void>) => void }) {
  const home = Id.AbsolutePath.make(await mkdtemp(join(tmpdir(), "abra-research-publication-")));
  t.onTestFinished(() => rm(home, { recursive: true, force: true }));
  const contract = { goal: "Investigate", acceptance: ["Explain"], constraints: [] };
  const scope = {
    schema_version: 1 as const,
    revision: 1,
    contract,
    fingerprint: scopeIdentity(1, contract),
  };
  const session = Id.SessionId.make("ses_research");
  const f = await retainedExecution({
    workflow_policy: "research-only",
    current_phase: "researching",
    active_role: "research",
    research_session_id: session,
    object_directory: Id.AbsolutePath.make(join(home, "objects")),
    base_commit: Id.Commit.make("a".repeat(40)),
    target_branch: Id.BranchName.make("main"),
    plan_fingerprint: scope.fingerprint,
    scope,
  });
  f.records.store = new FileStore(join(home, "store"));
  await run(
    f.records.store.set(Id.StorageKey.make(`execution/${f.execution.issue_id}`), f.execution),
  );
  const create = () =>
    new Reports(home, f.records, {} as never, f.locks, {} as never, () => Effect.void, {
      assertClean: () => Effect.void,
    });
  const reports = create();
  const input = {
    generation: 0,
    report_id: Id.ReportId.make("research-original"),
    conclusions: "Original findings",
    findings: [],
    acceptance: [{ criterion: "Explain", met: true, evidence: "Observed" }],
    limitations: [],
  };
  const path = Id.AbsolutePath.make(
    join(home, ".abracode/reports", f.execution.issue_id, input.report_id + ".md"),
  );
  const content = researchMarkdown(f.execution, input.report_id, input);
  const receipt = {
    schema_version: 1 as const,
    issue_id: f.execution.issue_id,
    execution_id: f.execution.execution_id,
    report_id: input.report_id,
    session_id: session,
    base_commit: f.execution.base_commit!,
    scope_fingerprint: scope.fingerprint,
    hash: reportHash(content),
    bytes: Buffer.byteLength(content),
    path,
  };
  return { ...f, home, reports, create, input, path, content, receipt, session };
}

for (const installed of [false, true])
  test(`retained research intent recovers its original identity with installed bytes=${installed}`, async (t) => {
    const f = await fixture(t);
    const e = await run(
      f.records.commitOwned(f.execution, {
        report_intent: { receipt: f.receipt, content: f.content, evidence: f.input },
        report_acceptance_met: true,
      }),
    );
    if (installed) {
      await mkdir(dirname(f.path), { recursive: true });
      await writeFile(f.path, f.content);
    }
    // Completion can retire the active role before controller-owned intent recovery.
    const { active_role: _role, ...completed } = e;
    await run(f.records.store.set(Id.StorageKey.make(`execution/${e.issue_id}`), completed));
    const recovered = await run(f.create().verify(completed));
    assert.deepEqual(recovered.report_receipt, f.receipt);
    assert.equal(await run(f.create().read(recovered)), f.content);
    assert.equal(await readFile(f.path, "utf8"), f.content);
  });

test("research receipt interruption preserves installed bytes and restarts without recapturing findings", async (t) => {
  const f = await fixture(t);
  const set = f.records.store.set.bind(f.records.store);
  f.records.store.set = (key, value) => {
    if (
      key === `execution/${f.execution.issue_id}` &&
      (value as { report_receipt?: unknown }).report_receipt
    ) {
      f.records.store.set = set;
      return Effect.fail(new CrewError("STORAGE", "Receipt interrupted"));
    }
    return set(key, value);
  };
  await assert.rejects(run(f.reports.submit(f.session, f.input)), /Receipt interrupted/);
  assert.equal(await readFile(f.path, "utf8"), f.content);
  const retained = (await run(f.records.execution(f.execution.issue_id)))!;
  assert.equal(retained.report_receipt, undefined);
  assert.deepEqual((await run(f.create().verify(retained))).report_receipt, f.receipt);
});

test("research receipt refuses a stop after installation without removing preserved files", async (t) => {
  const f = await fixture(t),
    update = f.records.update.bind(f.records);
  let calls = 0;
  f.records.update = (id, change) =>
    Effect.gen(function* () {
      if (++calls === 2) yield* update(id, (e) => ({ ...e, stop_status: "requested" }));
      return yield* update(id, change);
    });
  await assert.rejects(run(f.reports.submit(f.session, f.input)), /superseded/);
  assert.equal(await readFile(f.path, "utf8"), f.content);
  assert.equal((await run(f.records.execution(f.execution.issue_id)))!.report_receipt, undefined);
});

for (const obstacle of ["conflict", "symlink", "directory"])
  test(`research refuses ${obstacle} and preserves unrelated evidence`, async (t) => {
    const f = await fixture(t);
    await mkdir(dirname(f.path), { recursive: true });
    const other = join(f.home, "unrelated");
    await writeFile(other, "preserve");
    if (obstacle === "conflict") await writeFile(f.path, "preserve");
    else if (obstacle === "symlink") await symlink(other, f.path);
    else await mkdir(f.path);
    await assert.rejects(run(f.reports.submit(f.session, f.input)), /digest|regular file/);
    assert.equal(await readFile(other, "utf8"), "preserve");
    assert.equal((await run(f.records.execution(f.execution.issue_id)))!.report_receipt, undefined);
    if (obstacle === "conflict") assert.equal(await readFile(f.path, "utf8"), "preserve");
  });

test("research owner refuses foreign retained paths, oversized content, scope and base mismatches", async (t) => {
  const f = await fixture(t);
  await assert.rejects(
    run(
      f.reports.verify({
        ...f.execution,
        report_intent: {
          receipt: { ...f.receipt, path: Id.AbsolutePath.make(join(f.home, "other")) },
          content: f.content,
        },
      }),
    ),
    /identity changed/,
  );
  await assert.rejects(
    run(
      f.reports.submit(f.session, {
        ...f.input,
        conclusions: "x".repeat(16384),
        limitations: Array(5).fill("x".repeat(16384)),
      }),
    ),
    /64 KiB/,
  );
  await assert.rejects(
    run(
      f.reports.submit(f.session, {
        ...f.input,
        acceptance: [{ criterion: "Foreign", met: true, evidence: "No" }],
      }),
    ),
    /every scoped/,
  );
  await assert.rejects(
    run(
      f.reports.submit(f.session, {
        ...f.input,
        findings: [
          {
            finding: "Wrong base",
            evidence: [
              { path: Id.SafeRelativePath.make("file.ts"), base: Id.Commit.make("b".repeat(40)) },
            ],
          },
        ],
      }),
    ),
    /retained research base/,
  );
  const receipt = await run(f.reports.submit(f.session, f.input));
  const e = (await run(f.records.execution(f.execution.issue_id)))!;
  await assert.rejects(
    run(f.reports.read({ ...e, report_receipt: { ...receipt, bytes: receipt.bytes + 1 } })),
    /digest/,
  );
});

test("frozen research leads with its conclusion and limitations, retaining or replacing diagrams exactly", async (t) => {
  const f = await fixture(t);
  const { workGraphAt } = await import("../helpers/work-database.ts");
  const { graph } = await workGraphAt(t);
  const issue = await run(
    graph.create({
      title: "Investigate",
      description: "Read the fixture",
      repository_id: f.execution.repository_id,
      request_id: Id.RequestId.make("capture"),
      priority: 1,
      dependencies: [],
    }),
  );
  const diagrams = Array.from({ length: 32 }, (_, i) => ({
    title: "View " + i,
    source: "flowchart LR\n A --> B",
  }));
  const evidence = { ...f.input, diagrams, limitations: ["Only the fixture was inspected."] };
  const e = {
    ...f.execution,
    issue_id: issue.id,
    report_receipt: { ...f.receipt, issue_id: issue.id },
    report_acceptance_met: true,
  };
  const markdown = researchMarkdown(e, f.input.report_id, evidence);
  const receipt = {
    ...e.report_receipt,
    hash: reportHash(markdown),
    bytes: Buffer.byteLength(markdown),
  };
  const saved = {
    ...e,
    report_receipt: receipt,
    report_intent: { receipt, content: markdown, evidence },
  };
  const { captureReportSnapshot } = await import("../../src/reporting/report-snapshot.ts");
  const capture = (override?: typeof diagrams) =>
    run(captureReportSnapshot(graph, saved, markdown, undefined, override));
  const retained = await capture();
  assert.match(retained.summary, /Research conclusion · Original findings/);
  assert.deepEqual(retained.handoff?.limitations, evidence.limitations);
  assert.deepEqual(retained.diagrams, diagrams);
  assert.deepEqual((await capture([])).diagrams, []);
  assert.deepEqual(
    (await capture(diagrams.slice().reverse())).diagrams,
    diagrams.slice().reverse(),
  );
  await assert.rejects(capture([...diagrams, diagrams[0]!]));
});
