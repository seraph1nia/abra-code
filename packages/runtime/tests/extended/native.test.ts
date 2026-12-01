import { nativeTest } from "../e2e/native-fixture.ts";
import { join } from "node:path";

const selected = process.env.ABRACODE_TEST_JOURNEY;
for (const journey of selected ? [selected] : ["sandbox-issue", "sandbox-gateway"]) {
  const evidence = process.env.ABRACODE_TEST_EVIDENCE_DIR;
  nativeTest(`native verification for ${journey}`, {
    journey,
    ...(journey === "sandbox-issue" && { timeout: 1020000 }),
    evidenceDirectory: evidence && !selected ? join(evidence, journey) : evidence,
  });
}
