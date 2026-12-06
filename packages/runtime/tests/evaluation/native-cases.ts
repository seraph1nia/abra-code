import assert from "node:assert/strict";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { TestContext } from "vite-plus/test";
import { qualifyMissionCheck } from "./native-check.ts";
import { nativeEnvironment } from "../helpers/native-environment.ts";
import { startNativeHarness } from "../e2e/native-harness.ts";
import { missionJourney } from "../e2e/journeys/missions.ts";
import { nativeDecisionCase, nativeLostPromptCase } from "../e2e/journeys/mission-decision.ts";
import { missionCells } from "../e2e/journeys/mission-cells.ts";
import type { CaseId, Declaration } from "./corpus.ts";
import type { TrialContext } from "./context.ts";
import type { CaseObservation } from "./cases.ts";

/** Concrete native adapters under the existing bounded corpus schedule, never a fixture fallback. */
export async function nativeCase(
  t: TestContext,
  id: CaseId,
  context: TrialContext,
  declaration: Declaration,
): Promise<CaseObservation> {
  const evidence = join(declaration.output, "native-" + id);
  const environment = nativeEnvironment();
  if (environment.mode !== "ax") throw Error("Qualified AX environment required");
  if (id === "E1" || id === "E4") {
    const proof = await qualifyMissionCheck(environment, evidence);
    assert.equal(proof.complete && proof.cleanup_complete && proof.fixture_cleanup_complete, true);
    return {
      disposition: "pass",
      observations: {
        evidence,
        native_command_assertions: proof.native_corpus,
        recovered_original_allocation: proof.lost_allocation_reply,
        complete: true,
        model_admissions: 0,
      },
    };
  }
  if (id === "E6" && declaration.configuration !== "campaign")
    throw Error(
      "Select --configuration campaign for the native cell case; ordinary baseline comparison selects E3",
    );
  await mkdir(evidence, { mode: 0o700 });
  await writeFile(join(evidence, "manifest.json"), JSON.stringify(declaration, null, 2) + "\n", {
    mode: 0o600,
    flag: "wx",
  });
  const before = {
    cells: process.env.ABRACODE_MISSION_CELLS,
    profile: process.env.ABRACODE_MISSION_PROFILE,
    lost: process.env.ABRACODE_MISSION_LOST_PROMPT,
    journey: process.env.ABRACODE_TEST_JOURNEY,
  };
  process.env.ABRACODE_MISSION_CELLS = id === "E6" ? "1" : "0";
  process.env.ABRACODE_MISSION_PROFILE = declaration.profile;
  process.env.ABRACODE_MISSION_LOST_PROMPT = id === "E5" ? "1" : "0";
  process.env.ABRACODE_TEST_JOURNEY = "sandbox-missions";
  try {
    const lifetime = {
      task: t.task,
      onTestFinished: (close: () => void | Promise<void>) =>
        context.own("native fixture lifetime including partial startup", evidence, async () => {
          await close();
        }),
    } as TestContext;
    const h = await startNativeHarness(lifetime, {
      journey: "sandbox-missions",
      evidenceDirectory: evidence,
    });
    context.own("native controller and owned actors", h.root, () => h.close());
    if (id === "E2") await nativeDecisionCase(h);
    else if (id === "E5") await nativeLostPromptCase(h);
    else {
      await missionJourney(h);
      if (id === "E6") await missionCells(h);
    }
    const observations = JSON.parse(
      await readFile(
        join(
          evidence,
          id === "E2" || id === "E5"
            ? `native-${id}.json`
            : id === "E6"
              ? "three-cells.json"
              : "mission-campaign.json",
        ),
        "utf8",
      ),
    );
    return {
      disposition: "pass",
      observations: { evidence, native_assertions: observations, autonomous_quality: "not_run" },
    };
  } catch (error) {
    await writeFile(
      join(evidence, "native-case-error.json"),
      JSON.stringify(
        {
          name: error instanceof Error ? error.name : "NativeCaseFailure",
          message: error instanceof Error ? error.message.slice(0, 2048) : "Native case failed",
          frames:
            error instanceof Error
              ? error.stack
                  ?.split("\n")
                  .filter((line) => /^\s+at /.test(line))
                  .slice(0, 12)
              : [],
        },
        null,
        2,
      ) + "\n",
      { mode: 0o600, flag: "wx" },
    );
    throw error;
  } finally {
    for (const [key, value] of Object.entries({
      ABRACODE_MISSION_CELLS: before.cells,
      ABRACODE_MISSION_PROFILE: before.profile,
      ABRACODE_MISSION_LOST_PROMPT: before.lost,
      ABRACODE_TEST_JOURNEY: before.journey,
    }))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  }
}
