import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { observedBrowserSnapshot } from "../e2e/journeys/browser-proof.ts";
import type { TranscriptTool } from "@abracode/contracts/web/presentation-contracts";

test("browser proof requires an actual completed snapshot and accepts recovery after a failed attempt", () => {
  const failed: TranscriptTool = {
    id: "first",
    name: "shell",
    status: "completed",
    input: "agent-browser snapshot -i",
    result: "Browser unavailable",
  };
  const ready: TranscriptTool = { ...failed, id: "second", result: '- button "Ready" [ref=e1]' };
  assert.equal(observedBrowserSnapshot([failed, ready]), ready);
  assert.equal(observedBrowserSnapshot([failed, { ...ready, status: "running" }]), undefined);
  assert.equal(
    observedBrowserSnapshot([{ ...ready, input: "agent-browser screenshot" }]),
    undefined,
  );
});
