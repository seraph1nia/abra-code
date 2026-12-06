import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { declareEvaluation, implementationDigest } from "../evaluation/corpus.ts";
import { runEvaluation, reconcileInterruptedEvaluation } from "../evaluation/runner.ts";

async function declaration(t: { onTestFinished: (close: () => Promise<void>) => void }) {
  const root = await mkdtemp(join(tmpdir(), "abra-evaluation-proof-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  return declareEvaluation({
    revision: "test",
    implementation_digest: await implementationDigest(),
    output: join(root, "result"),
  });
}

test("six-case fixture run retains independent oracles, exact outcomes, unavailable costs and owned cleanup", async (t) => {
  const plan = await declaration(t);
  const result = await runEvaluation(plan);
  assert.equal(
    result.acceptance,
    "incomplete_or_failed",
    JSON.stringify(
      result.results.map(({ case_id, disposition, reason }) => ({ case_id, disposition, reason })),
    ),
  );
  assert.equal(result.results.length, 6);
  assert.deepEqual(
    result.results.map((entry) => [entry.case_id, entry.disposition]),
    [
      ["E1", "pass"],
      ["E2", "pass"],
      ["E3", "blocked"],
      ["E4", "pass"],
      ["E5", "pass"],
      ["E6", "blocked"],
    ],
    JSON.stringify(
      result.results.map(({ case_id, disposition, reason }) => ({ case_id, disposition, reason })),
    ),
  );
  assert.ok(
    result.results.every((entry) => entry.cleanup_complete && entry.evidence_mode === "fixture"),
  );
  const summary = JSON.parse(await readFile(join(plan.output, "summary.json"), "utf8"));
  assert.deepEqual(summary, result);
  for (const trial of result.results) {
    assert.deepEqual(
      trial,
      JSON.parse(
        await readFile(join(plan.output, `trial-${trial.trial}-${trial.case_id}.json`), "utf8"),
      ),
    );
    assert.deepEqual(trial.usage, { tokens: null, cost: null, human_minutes: null });
  }
  const misleading = result.results.find((entry) => entry.case_id === "E4")!;
  assert.equal(
    (misleading.observations as { candidate_acceptance: string }).candidate_acceptance,
    "rejected",
  );
  await assert.rejects(runEvaluation(plan), { code: "EEXIST" });
});

test("changed declaration is refused before output allocation", async (t) => {
  const plan = await declaration(t);
  await assert.rejects(runEvaluation({ ...plan, seed: plan.seed + 1 }), /declared identity/);
  await assert.rejects(access(plan.output), { code: "ENOENT" });
});

test("partial startup failure and cancellation preserve all declared outcomes and close only owned resources", async (t) => {
  const plan = await declaration(t);
  const abort = new AbortController();
  let closed = 0;
  let temporary = "";
  const result = await runEvaluation(plan, {
    signal: abort.signal,
    execute: async (_id, context) => {
      temporary = context.root;
      context.own("fixture", "owned-case", () => {
        closed++;
      });
      abort.abort();
      throw Error("Partial startup failure");
    },
  });
  assert.equal(closed, 1);
  assert.equal(result.results[0]!.disposition, "fail");
  assert.ok(result.results.slice(1).every((entry) => entry.disposition === "not_run"));
  assert.equal(result.results.length, plan.schedule.length);
  await assert.rejects(access(temporary), { code: "ENOENT" });
});

test("command deadlines stop the owned process and fixture commands do not inherit credentials", async (t) => {
  const plan = await declaration(t);
  let pid: number | undefined;
  const result = await runEvaluation(plan, {
    execute: async (_id, context) => {
      const sentinel = "ABRACODE_EVALUATION_PRIVATE_SENTINEL";
      const previous = process.env[sentinel];
      process.env[sentinel] = "never-in-child";
      try {
        await context.command([
          process.execPath,
          "-e",
          `if(process.env.${sentinel})process.exit(2)`,
        ]);
      } finally {
        if (previous === undefined) delete process.env[sentinel];
        else process.env[sentinel] = previous;
      }
      const path = join(context.root, "process.pid");
      await assert.rejects(
        context.command(
          [
            process.execPath,
            "-e",
            "require('node:fs').writeFileSync(process.argv[1],String(process.pid));setInterval(()=>{},1000)",
            path,
          ],
          context.root,
          250,
        ),
        { code: "COMMAND_TIMEOUT" },
      );
      pid = Number(await readFile(path, "utf8"));
      assert.throws(() => process.kill(pid!, 0), { code: "ESRCH" });
      return { disposition: "pass", observations: { stopped_pid: pid } };
    },
  });
  assert.equal(result.acceptance, "pass");
});

test("native declarations stay blocked without substituting fixture commands", async (t) => {
  const fixture = await declaration(t);
  const plan = declareEvaluation({
    revision: fixture.code_revision,
    implementation_digest: fixture.implementation_digest,
    output: fixture.output,
    mode: "native",
  });
  const result = await runEvaluation(plan);
  assert.equal(result.acceptance, "incomplete_or_failed");
  assert.equal(result.results.length, 6);
  for (const trial of result.results) {
    assert.equal(trial.disposition, "blocked");
    assert.equal(trial.evidence_mode, "native");
    assert.equal(trial.cleanup_complete, true);
    assert.deepEqual(trial.commands, []);
  }
});

test("outer native owner retains immutable results and terminalizes an abruptly exited schedule without inventing cleanup", async (t) => {
  const plan = await declaration(t);
  await mkdir(plan.output);
  await writeFile(join(plan.output, "manifest.json"), JSON.stringify(plan));
  const first = plan.schedule[0]!;
  await writeFile(
    join(plan.output, `trial-${first.trial}-${first.case_id}-started.json`),
    JSON.stringify({ ...first, declaration_id: plan.id, started_at: "2026-12-04T00:00:00.000Z" }),
  );
  const summary = await reconcileInterruptedEvaluation(plan);
  assert.equal(summary.schedule_complete, true);
  assert.equal(summary.acceptance, "incomplete_or_failed");
  assert.equal(summary.results[0]!.disposition, "fail");
  assert.equal(summary.results[0]!.cleanup_complete, false);
  assert.equal(summary.results[0]!.resources[0]!.released, false);
  assert.ok(
    summary.results.slice(1).every((row) => row.disposition === "not_run" && row.cleanup_complete),
  );
  const receipt = await readFile(
    join(plan.output, `trial-${first.trial}-${first.case_id}.json`),
    "utf8",
  );
  await reconcileInterruptedEvaluation(plan);
  assert.equal(
    await readFile(join(plan.output, `trial-${first.trial}-${first.case_id}.json`), "utf8"),
    receipt,
  );
});
