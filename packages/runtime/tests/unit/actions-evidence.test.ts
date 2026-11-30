import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { Effect } from "effect";
import { fixture } from "../fixtures.ts";
import { run } from "../effects.ts";
import { Forge } from "../../src/git/forge.ts";
import { actionsEvidence } from "../../src/git/actions.ts";
import { CrewError } from "../../src/domain.ts";
import * as Id from "@abracode/contracts/identities";

for (const mode of ["available", "logs-unavailable", "incomplete-jobs", "foreign-head"] as const)
  test(`Actions evidence ${mode} preserves bounded, independent failure detail`, async (t) => {
    const f = await run(fixture);
    t.onTestFinished(() => run(f.close()));
    const p = (await run(f.records.project(Id.RepositoryId.make("api"))))!;
    const head = Id.Commit.make("a".repeat(40));
    const calls: { args: string[]; limit?: number }[] = [];
    const forge = new Forge(
      {
        run: (_file, args, _cwd, _env, options) => {
          calls.push({ args, limit: options?.max_output_bytes });
          if (args[0] === "run")
            return mode === "logs-unavailable"
              ? Effect.fail(new CrewError("COMMAND_FAILED", "Logs permission unavailable"))
              : Effect.succeed("Run checks\tAssertion failed: missing invariant\n");
          if (args[1].includes("/jobs?"))
            return Effect.succeed(
              JSON.stringify([
                {
                  total_count: mode === "incomplete-jobs" ? 2 : 1,
                  jobs: [
                    {
                      id: 70,
                      run_id: 7,
                      name: "CI",
                      status: "completed",
                      conclusion: "failure",
                      steps: [{ name: "Test", conclusion: "failure" }],
                    },
                  ],
                },
              ]),
            );
          return Effect.succeed(
            JSON.stringify({
              id: 7,
              head_sha: mode === "foreign-head" ? "b".repeat(40) : head,
              run_attempt: 2,
              path: ".github/workflows/ci.yml",
              status: "completed",
              conclusion: "failure",
            }),
          );
        },
      },
      Id.Executable.make("fixture-forge"),
    );
    const evidence = await run(
      actionsEvidence(
        forge,
        p,
        "fixture/api",
        "https://example.invalid/fixture/api/actions/runs/7/job/70",
        head,
      ),
    );
    if (mode === "foreign-head") {
      assert.ok(evidence.evidence_unavailable);
      assert.equal("run_id" in evidence, false);
      return;
    }
    assert.equal("run_id" in evidence && evidence.run_id, 7);
    assert.equal("run_attempt" in evidence && evidence.run_attempt, 2);
    if (mode === "available") {
      assert.match("logs" in evidence ? (evidence.logs ?? "") : "", /missing invariant/);
      assert.equal(evidence.evidence_unavailable, undefined);
      const detail = calls.find((c) => c.args[0] === "run")!;
      assert.ok(detail.args.includes("--attempt"));
      assert.equal(detail.limit, 32768);
      assert.equal(detail.args.includes("--debug"), false);
    } else assert.ok(evidence.evidence_unavailable);
    assert.equal(
      calls.some((c) => c.args.includes("POST")),
      false,
    );
  });
