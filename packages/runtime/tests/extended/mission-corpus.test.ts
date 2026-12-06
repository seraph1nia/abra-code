import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import type { Declaration } from "../evaluation/corpus.ts";
import { runEvaluation } from "../evaluation/runner.ts";
import { nativeCase } from "../evaluation/native-cases.ts";

test.skipIf(!process.env.ABRACODE_EVALUATION_DECLARATION)(
  "declared native mission corpus retains each actual case and owned cleanup",
  { timeout: 5400000 },
  async (t) => {
    const declaration: Declaration = JSON.parse(process.env.ABRACODE_EVALUATION_DECLARATION!);
    assert.equal(declaration.mode, "native");
    const result = await runEvaluation(declaration, {
      execute: (id, context, plan) => nativeCase(t, id, context, plan),
    });
    assert.equal(
      result.acceptance,
      "pass",
      JSON.stringify(
        result.results.map((r) => ({
          case: r.case_id,
          result: r.disposition,
          reason: r.reason,
          cleanup: r.cleanup_complete,
        })),
      ),
    );
  },
);
