import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nativeEnvironment } from "../helpers/native-environment.ts";
import { qualifyMissionCheck } from "../evaluation/native-check.ts";

test.skipIf(!process.env.ABRA_CODING_ENVIRONMENT)(
  "campaign composite command worker qualifies without issue identity or model credentials",
  { timeout: 600000 },
  async (t) => {
    const environment = nativeEnvironment();
    assert.equal(environment.mode, "ax");
    if (environment.mode !== "ax") throw Error("Qualified AX environment required");
    const evidence =
      process.env.ABRACODE_TEST_EVIDENCE_DIR ??
      (await mkdtemp(join(tmpdir(), "abra-mission-check-evidence-")));
    if (!process.env.ABRACODE_TEST_EVIDENCE_DIR)
      t.onTestFinished(() => rm(evidence, { recursive: true, force: true }));
    const proof = await qualifyMissionCheck(environment, evidence);
    assert.equal(proof.complete, true);
    assert.equal(proof.cleanup_complete, true);
    assert.equal(proof.fixture_cleanup_complete, true);
    await assert.rejects(qualifyMissionCheck(environment, evidence), { code: "EEXIST" });
  },
);
