import { test } from "vite-plus/test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { declareEvaluation, implementationDigest } from "../evaluation/corpus.ts";
import { privateCommand } from "../../src/sandbox/credential-material.ts";
import { nativeEnvironment } from "../helpers/native-environment.ts";
import { startNativeHarness } from "../e2e/native-harness.ts";
import { nativeDecisionCase } from "../e2e/journeys/mission-decision.ts";
import { missionCells } from "../e2e/journeys/mission-cells.ts";
import { missionJourney } from "../e2e/journeys/missions.ts";
import { Schema } from "effect";
import { MissionProfile } from "../evaluation/mission-definition.ts";

test.skipIf(!process.env.ABRA_CODING_ENVIRONMENT)(
  "native fixed-provider account migration retains independent checkpoints and deliveries",
  { timeout: 900000 },
  async (t) => {
    nativeEnvironment();
    const evidence = process.env.ABRACODE_TEST_EVIDENCE_DIR;
    if (!evidence) throw Error("Select a new retained mission evidence directory");
    const declaration = declareEvaluation({
      profile: Schema.decodeUnknownSync(MissionProfile)(
        process.env.ABRACODE_MISSION_PROFILE ?? "standard",
      ),
      revision: (await privateCommand(["git", "rev-parse", "HEAD"])).toString().trim(),
      implementation_digest: await implementationDigest(),
      mode: "native",
      configuration:
        process.env.ABRACODE_MISSION_CONFIGURATION === "ordinary-issues"
          ? "ordinary-issues"
          : "campaign",
      cases: [
        "E3",
        ...(process.env.ABRACODE_MISSION_PROFILE === "recovery" ? ["E5" as const] : []),
        ...(process.env.ABRACODE_MISSION_CELLS === "1" ? ["E2" as const, "E6" as const] : []),
      ],
      output: evidence,
    });
    await mkdir(evidence, { recursive: true, mode: 0o700 });
    await writeFile(join(evidence, "manifest.json"), JSON.stringify(declaration, null, 2) + "\n", {
      mode: 0o600,
      flag: "wx",
    });
    const h = await startNativeHarness(t, {
      journey: "sandbox-missions",
      evidenceDirectory: evidence,
    });
    await missionJourney(h);
    if (process.env.ABRACODE_MISSION_CELLS === "1") {
      await nativeDecisionCase(h);
      await missionCells(h);
    }
  },
);
