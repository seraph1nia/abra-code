import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { declareEvaluation } from "../evaluation/corpus.ts";

const input = { revision: "fixture-revision", implementation_digest: "a".repeat(64) };

test("evaluation declaration freezes all six cases without allocation and never selects a paid provider", () => {
  const declaration = declareEvaluation(input);
  assert.deepEqual(
    declaration.cases.map((entry) => entry.id),
    ["E1", "E2", "E3", "E4", "E5", "E6"],
  );
  assert.equal(declaration.real_model, "not_run");
  assert.equal(declaration.mode, "fixture");
  assert.equal(declaration.concurrency, 1);
  assert.equal(declaration.limits.evidence_bytes, 10 * 1024 * 1024);
  assert.ok(
    declaration.cases.every(
      (entry) =>
        /^[a-f0-9]{64}$/.test(entry.source_revision) && /^[a-f0-9]{64}$/.test(entry.oracle_digest),
    ),
  );
  assert.equal(declareEvaluation(input).id, declaration.id);
});

test("changed evaluation input cannot reuse a declaration identity", () => {
  const first = declareEvaluation(input);
  for (const change of [
    { seed: 43 },
    { revision: "changed" },
    { implementation_digest: "b".repeat(64) },
    { configuration: "campaign" as const },
    { mode: "native" as const },
    { cases: ["E4"] as const },
  ])
    assert.notEqual(declareEvaluation({ ...input, ...change }).id, first.id);
  assert.throws(() => declareEvaluation({ ...input, seed: -1 }));
  assert.throws(() => declareEvaluation({ ...input, cases: ["E1", "E1"] }));
});
