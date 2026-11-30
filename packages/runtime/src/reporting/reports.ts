import { WorkerReportRefusal } from "../errors.ts";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { Effect } from "effect";
import {
  AbsolutePath,
  ContentHash,
  IssueId,
  LockKey,
  ReportId,
  RequestId,
  SessionId,
} from "@abracode/contracts/identities";
import { CrewError, type Execution } from "../domain.ts";
import { decode } from "../decode.ts";
import { type Git } from "../git/repository.ts";
import { type Runtime } from "../opencode/runtime.ts";
import { type Locks } from "../storage/lock.ts";
import { type Records } from "../storage/store.ts";
import { type WorkGraph } from "../work/graph.ts";
import { isActiveWorker } from "../workflow/worker-assignment.ts";
import { verifyDiagrams } from "./diagrams.ts";
import { reportHash } from "./report-build.ts";
import {
  ReportEvidenceSchema,
  ReportInputSchema,
  researchMarkdown,
  type ReportReceiptSchema,
} from "./report-contracts.ts";
import { ReactDocumentRenderer } from "./report-export.ts";
import { ReportExports } from "./report-exports.ts";
import { SurfacePublications } from "../web/surface-publications.ts";
import { VisualReports } from "./visual-reports.ts";
import { ReportFile } from "./report-files.ts";

const digest = reportHash;

export class Reports {
  readonly surfaces: SurfacePublications;
  private visual: VisualReports;
  private exports: ReportExports;
  constructor(
    private home: AbsolutePath,
    private records: Records,
    git: Git,
    private locks: Locks,
    work: WorkGraph,
    notify: Runtime["notify"],
    private sandbox?: Pick<
      import("../workflow/coding-execution.ts").CodingExecution,
      "assertClean"
    >,
  ) {
    this.exports = new ReportExports(home, locks, new ReactDocumentRenderer(home, git.runner));
    this.surfaces = new SurfacePublications(records.store, locks);
    this.visual = new VisualReports(
      home,
      records,
      locks,
      work,
      notify,
      (e) => this.read(e),
      this.surfaces,
    );
  }
  private path(e: Execution, id: ReportId) {
    return AbsolutePath.make(join(this.home, ".abracode/reports", e.issue_id, `${id}.md`));
  }
  private file(e: Execution, id: ReportId) {
    return new ReportFile(this.home, [".abracode", "reports", e.issue_id], `${id}.md`, 65536);
  }
  private unchanged = Effect.fn("Reports.unchanged")({ self: this }, function* (e: Execution) {
    if (!this.sandbox)
      return yield* new CrewError(
        "SANDBOX_UNAVAILABLE",
        "Reconnect the assigned research actor before submitting its report",
      );
    yield* this.sandbox.assertClean(e);
  });
  submit = Effect.fn("Reports.submit")(
    { self: this },
    function* (session: SessionId, input: typeof ReportInputSchema.Type) {
      const a = yield* decode(ReportInputSchema, input, "research report");
      const assigned = yield* this.records.workerAssignment(session);
      if (!assigned || assigned.research_session_id !== session)
        return yield* new CrewError("RESEARCH_ROLE", "Assigned Research session required");
      return yield* this.locks.with(
        LockKey.make(`report-${digest(assigned.execution_id).slice(0, 40)}`),
        () =>
          Effect.gen({ self: this }, function* () {
            const e = (yield* this.records.execution(assigned.issue_id))!;
            if (
              e.report_receipt?.report_id === a.report_id &&
              e.report_receipt.session_id === session &&
              e.control_generation === a.generation
            ) {
              const evidence = yield* decode(ReportEvidenceSchema, a, "Research replay input");
              if (digest(researchMarkdown(e, a.report_id, evidence)) !== e.report_receipt.hash)
                return yield* new WorkerReportRefusal(
                  "REPORT_IMMUTABLE",
                  "Published report is immutable",
                );
              yield* this.readReceipt(e, e.report_receipt);
              if (!a.render) return e.report_receipt;
              const visual = e.visual_reports?.find(
                (b) => b.request.request_id === a.render!.request_id,
              );
              if (visual && isDeepStrictEqual(visual.request, a.render))
                return { ...e.report_receipt, visual };
            }
            if (
              e.workflow_policy !== "research-only" ||
              !isActiveWorker(e, session, { role: "research", generation: a.generation }) ||
              !e.scope
            )
              return yield* new CrewError(
                "RESEARCH_ROLE",
                "Current Research assignment and generation required",
              );
            yield* this.unchanged(e);
            if (
              a.acceptance.length !== e.scope.contract.acceptance.length ||
              !a.acceptance.every((r, i) => r.criterion === e.scope!.contract.acceptance[i])
            )
              return yield* new WorkerReportRefusal(
                "REPORT_ACCEPTANCE",
                "Report must address every scoped acceptance criterion in order",
              );
            for (const finding of a.findings)
              for (const reference of finding.evidence) {
                if (reference.path && reference.base !== e.base_commit)
                  return yield* new WorkerReportRefusal(
                    "REPORT_BASE",
                    "File evidence must use the retained research base",
                  );
              }
            const evidence = yield* decode(ReportEvidenceSchema, a, "Research publication input");
            if (!e.report_receipt && !e.report_intent)
              yield* verifyDiagrams(
                (evidence.diagrams ?? []).map((d, i) => ({
                  id: `research-${i}`,
                  source: d.source,
                })),
              );
            const content = researchMarkdown(e, a.report_id, evidence);
            const bytes = Buffer.byteLength(content);
            if (!(bytes <= 65536))
              return yield* new WorkerReportRefusal("REPORT_LIMIT", "Report exceeds 64 KiB");
            const receipt: typeof ReportReceiptSchema.Type = {
              schema_version: 1,
              issue_id: e.issue_id,
              execution_id: e.execution_id,
              report_id: a.report_id,
              session_id: session,
              base_commit: e.base_commit!,
              scope_fingerprint: e.scope.fingerprint,
              hash: ContentHash.make(digest(content)),
              bytes,
              path: this.path(e, a.report_id),
            };
            const current = yield* this.records.update(e.issue_id, (current) => {
              if (
                current.execution_id !== e.execution_id ||
                current.prompt_id !== e.prompt_id ||
                current.base_commit !== receipt.base_commit ||
                current.scope?.fingerprint !== receipt.scope_fingerprint ||
                !isActiveWorker(current, session, { role: "research", generation: a.generation })
              )
                throw new CrewError(
                  "REPORT_STALE",
                  "Research assignment changed during report validation",
                );
              if (current.report_intent && current.report_intent.receipt.hash !== receipt.hash)
                throw new CrewError(
                  "REPORT_REBIND",
                  "Report publication already identifies different content",
                );
              if (current.report_receipt && current.report_receipt.hash !== receipt.hash)
                throw new CrewError("REPORT_IMMUTABLE", "Published report is immutable");
              return {
                ...current,
                report_intent: { receipt, content, evidence },
                report_acceptance_met: a.acceptance.every((r) => r.met),
              };
            });
            const { receipt: published } = yield* this.publish(current, true);
            if (!a.render) return published;
            const visual = yield* this.visual.attach(
              session,
              current.issue_id,
              a.generation,
              a.render,
            );
            return { ...published, visual };
          }),
      );
    },
  );
  private publish = Effect.fn("Reports.publish")(
    { self: this },
    function* (e: Execution, fromWorker = false) {
      const intent = e.report_intent;
      if (!intent)
        return yield* new CrewError(
          "REPORT_REQUIRED",
          "No retained research report publication intent",
        );
      const { receipt, content } = intent;
      if (
        receipt.path !== this.path(e, receipt.report_id) ||
        digest(content) !== receipt.hash ||
        Buffer.byteLength(content) !== receipt.bytes
      )
        return yield* new CrewError("REPORT_IDENTITY", "Report publication identity changed");
      const { result: current } = yield* this.file(e, receipt.report_id).publish(
        { text: content, identity: receipt, expectedPath: receipt.path },
        this.records.update(e.issue_id, (current) => {
          if (
            current.execution_id !== e.execution_id ||
            current.control_generation !== e.control_generation ||
            current.research_session_id !== receipt.session_id ||
            current.prompt_id !== e.prompt_id ||
            current.stop_status ||
            current.current_phase !== "researching" ||
            (fromWorker &&
              !isActiveWorker(current, receipt.session_id, {
                role: "research",
                generation: e.control_generation,
              })) ||
            current.base_commit !== receipt.base_commit ||
            current.scope?.fingerprint !== receipt.scope_fingerprint ||
            current.report_intent?.receipt.hash !== receipt.hash
          )
            throw new CrewError("REPORT_STALE", "Report publication was superseded");
          return { ...current, report_receipt: receipt };
        }),
      );

      if (!current) return yield* new CrewError("REPORT_STALE", "Report receipt commit missing");
      return { execution: current, receipt };
    },
  );

  generate = (...args: Parameters<VisualReports["generate"]>) => this.visual.generate(...args);
  saveSurface = (...args: Parameters<VisualReports["saveSurface"]>) =>
    this.visual.saveSurface(...args);
  exportDocument = (issue: IssueId, request: RequestId, hash: ContentHash) =>
    this.visual.readDocument(issue, request, hash).pipe(
      Effect.flatMap((a) => this.exports.create(a.json, hash)),
      Effect.map(({ html: _html, ...receipt }) => receipt),
    );
  readExport = (issue: IssueId, request: RequestId, hash: ContentHash, exporter: ContentHash) =>
    this.visual
      .readDocument(issue, request, hash)
      .pipe(Effect.andThen(this.exports.read(hash, exporter)));
  readonly reconcile = Effect.suspend(() => this.visual.recover());
  readDocument = (...args: Parameters<VisualReports["readDocument"]>) =>
    this.visual.readDocument(...args);
  private readReceipt = Effect.fn("Reports.readReceipt")(
    { self: this },
    function* (e: Execution, receipt: typeof ReportReceiptSchema.Type) {
      if (
        receipt.path !== this.path(e, receipt.report_id) ||
        receipt.issue_id !== e.issue_id ||
        receipt.execution_id !== e.execution_id ||
        receipt.base_commit !== e.base_commit ||
        receipt.session_id !== e.research_session_id ||
        receipt.scope_fingerprint !== e.scope?.fingerprint
      )
        return yield* new CrewError(
          "REPORT_IDENTITY",
          "Report receipt does not match the execution",
        );
      const { text: content } = yield* this.file(e, receipt.report_id).read(receipt);
      return content;
    },
  );
  read = (e: Execution) =>
    e.report_receipt
      ? this.readReceipt(e, e.report_receipt)
      : Effect.fail(new CrewError("REPORT_REQUIRED", "Research report is not published"));
  verify = Effect.fn("Reports.verify")({ self: this }, function* (e: Execution) {
    if (!e.report_receipt && e.report_intent) e = (yield* this.publish(e)).execution;
    if (!(e.report_receipt && e.report_acceptance_met))
      return yield* new CrewError(
        "REPORT_REQUIRED",
        "A valid report meeting the scoped acceptance criteria is required",
      );
    yield* this.read(e);
    return e;
  });
}
