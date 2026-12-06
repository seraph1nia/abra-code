import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, rename, access, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema } from "effect";
import { safeEvidence } from "../operational/evidence.ts";
import {
  declareEvaluation,
  implementationDigest,
  type Declaration,
  type CaseId,
} from "./corpus.ts";
import { TrialContext } from "./context.ts";
import { executeCase, type CaseObservation } from "./cases.ts";

const Disposition = Schema.Literals(["pass", "fail", "blocked", "not_run"]);
export const TrialResult = Schema.Struct({
  trial: Schema.Int,
  case_id: Schema.String,
  declaration_id: Schema.String,
  evidence_mode: Schema.Literals(["fixture", "native"]),
  disposition: Disposition,
  reason: Schema.String,
  duration_ms: Schema.NullOr(Schema.Finite),
  started_at: Schema.NullOr(Schema.String),
  ended_at: Schema.String,
  observations: Schema.Unknown,
  cleanup_complete: Schema.Boolean,
  resources: Schema.Array(
    Schema.Struct({ kind: Schema.String, identity: Schema.String, released: Schema.Boolean }),
  ),
  commands: Schema.Unknown,
  usage: Schema.Struct({ tokens: Schema.Null, cost: Schema.Null, human_minutes: Schema.Null }),
});
export type TrialResult = typeof TrialResult.Type;
interface Options {
  signal?: AbortSignal;
  execute?: (
    id: CaseId,
    context: TrialContext,
    declaration: Declaration,
  ) => Promise<CaseObservation>;
}
const file = (path: string, value: unknown) =>
  writeFile(path, JSON.stringify(value, null, 2) + "\n", { mode: 0o600, flag: "wx" });

export const evaluationSummary = (declaration: Declaration, results: readonly TrialResult[]) => ({
  declaration_id: declaration.id,
  schedule_complete: results.length === declaration.schedule.length,
  acceptance:
    results.length === declaration.schedule.length && results.every((r) => r.disposition === "pass")
      ? "pass"
      : "incomplete_or_failed",
  real_model: "not_run",
  results,
  limitations: [
    "Deterministic fixture assertions do not prove autonomous model quality",
    "Tokens, cost and human labor savings are unavailable",
    "Native campaign and browser evidence require separate declared journeys",
  ],
});

export async function runEvaluation(declaration: Declaration, options: Options = {}) {
  assert.deepEqual(
    declaration,
    declareEvaluation({
      revision: declaration.code_revision,
      implementation_digest: declaration.implementation_digest,
      seed: declaration.seed,
      mode: declaration.mode,
      configuration: declaration.configuration,
      profile: declaration.profile,
      cases: declaration.cases.map((entry) => entry.id),
      output: declaration.output,
    }),
    "Evaluation input differs from its declared identity",
  );
  assert.equal(
    declaration.implementation_digest,
    await implementationDigest(),
    "Evaluation implementation changed after declaration",
  );
  await mkdir(declaration.output, { mode: 0o700 });
  await file(join(declaration.output, "manifest.json"), declaration);
  const results: TrialResult[] = [];
  const summary = () => evaluationSummary(declaration, results);
  let serial = 0;
  const save = async () => {
    const temporary = join(declaration.output, `summary-${serial++}.pending`);
    await file(temporary, summary());
    await rename(temporary, join(declaration.output, "summary.json"));
  };
  await save();
  for (const trial of declaration.schedule) {
    const started = performance.now();
    let startedAt: string | null = null;
    let disposition: typeof Disposition.Type = "not_run",
      reason = "Run cancelled before trial admission";
    let observations: unknown = {};
    let root: string | undefined, context: TrialContext | undefined;
    let cleanup = true;
    const abort = new AbortController();
    const timer = setTimeout(
      () => abort.abort(new Error("Case deadline exhausted")),
      declaration.limits.case_seconds * 1000,
    );
    const signal = options.signal ? AbortSignal.any([options.signal, abort.signal]) : abort.signal;
    try {
      if (!options.signal?.aborted) {
        assert.equal(
          await implementationDigest(),
          declaration.implementation_digest,
          "Implementation changed before trial admission",
        );
        startedAt = new Date().toISOString();
        await file(join(declaration.output, `trial-${trial.trial}-${trial.case_id}-started.json`), {
          ...trial,
          declaration_id: declaration.id,
          started_at: startedAt,
        });
        root = await mkdtemp(join(tmpdir(), "abra-mission-trial-"));
        context = new TrialContext(root, signal, declaration.limits);
        const ownedRoot = root;
        context.own("trial root", ownedRoot, () => rm(ownedRoot, { recursive: true, force: true }));
        const result = await (options.execute ?? executeCase)(trial.case_id, context, declaration);
        assert.equal(
          await implementationDigest(),
          declaration.implementation_digest,
          "Implementation changed while the trial was running",
        );
        disposition = signal.aborted ? "fail" : result.disposition;
        reason = signal.aborted
          ? "Trial cancelled or deadline exhausted"
          : (result.reason ?? "Declared case assertions satisfied");
        observations = safeEvidence(result.observations);
      }
    } catch (error) {
      disposition = "fail";
      reason = signal.aborted
        ? "Trial cancelled or deadline exhausted"
        : error instanceof Error
          ? error.message.slice(0, 2048)
          : "Case failed";
    } finally {
      clearTimeout(timer);
      if (context) cleanup = await context.close();
      if (root) {
        try {
          await rm(root, { recursive: true, force: true });
          await assert.rejects(access(root), { code: "ENOENT" });
        } catch {
          cleanup = false;
        }
      }
    }
    if (!cleanup) {
      disposition = "fail";
      reason = "Owned resource cleanup is unconfirmed";
    }
    let record = Schema.decodeSync(TrialResult)({
      ...trial,
      declaration_id: declaration.id,
      evidence_mode: declaration.mode,
      disposition,
      reason,
      duration_ms: startedAt ? performance.now() - started : null,
      started_at: startedAt,
      ended_at: new Date().toISOString(),
      observations,
      cleanup_complete: cleanup,
      resources: context?.resources ?? [],
      commands: context?.commands ?? [],
      usage: { tokens: null, cost: null, human_minutes: null },
    });
    if (Buffer.byteLength(JSON.stringify(record)) > declaration.limits.evidence_bytes) {
      record = {
        ...record,
        disposition: "fail",
        reason: "Trial evidence exceeds its declared budget",
        observations: { unavailable: "Evidence exceeded the declared bound" },
        commands: [],
      };
    }
    await file(join(declaration.output, `trial-${trial.trial}-${trial.case_id}.json`), record);
    results.push(record);
    await save();
  }
  return summary();
}

/** The outer native owner runs this only after its child/namespace exits.
 * Existing immutable rows survive; a started trial never receives invented cleanup. */
export async function reconcileInterruptedEvaluation(declaration: Declaration) {
  const manifest = JSON.parse(await readFile(join(declaration.output, "manifest.json"), "utf8"));
  assert.deepEqual(manifest, declaration, "Cannot reconcile a different declared run");
  const results: TrialResult[] = [];
  for (const trial of declaration.schedule) {
    const path = join(declaration.output, `trial-${trial.trial}-${trial.case_id}.json`);
    let record: TrialResult;
    try {
      record = Schema.decodeUnknownSync(TrialResult)(JSON.parse(await readFile(path, "utf8")));
      assert.equal(record.declaration_id, declaration.id);
      assert.equal(record.trial, trial.trial);
      assert.equal(record.case_id, trial.case_id);
    } catch (error) {
      if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT"))
        throw error;
      let startedAt: string | null = null;
      let started = false;
      try {
        const admission = JSON.parse(
          await readFile(
            join(declaration.output, `trial-${trial.trial}-${trial.case_id}-started.json`),
            "utf8",
          ),
        );
        assert.equal(admission.declaration_id, declaration.id);
        startedAt = typeof admission.started_at === "string" ? admission.started_at : null;
        started = true;
      } catch (error) {
        if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT"))
          throw error;
      }
      record = {
        ...trial,
        declaration_id: declaration.id,
        evidence_mode: declaration.mode,
        disposition: started ? "fail" : "not_run",
        reason: started
          ? "Native runner exited before a terminal receipt; owned cleanup is unconfirmed"
          : "Native runner exited before trial admission",
        duration_ms: null,
        started_at: startedAt,
        ended_at: new Date().toISOString(),
        observations: { interruption: true, duration: "unavailable" },
        cleanup_complete: !started,
        resources: started
          ? [
              {
                kind: "interrupted native trial custody",
                identity: `native-${trial.case_id}`,
                released: false,
              },
            ]
          : [],
        commands: [],
        usage: { tokens: null, cost: null, human_minutes: null },
      };
      await file(path, record);
    }
    results.push(record);
  }
  const summary = evaluationSummary(declaration, results);
  const temporary = join(declaration.output, "interrupted-summary.pending");
  await file(temporary, summary);
  await rename(temporary, join(declaration.output, "summary.json"));
  return summary;
}
