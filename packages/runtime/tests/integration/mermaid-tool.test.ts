import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { strictInput } from "../../src/opencode/tool-definition.ts";
import { DiagramVerifyInputSchema } from "@abracode/contracts/presentation/diagrams";

test("verifier rejects file execution inputs but classifies literal unsafe source diagnostically", () => {
  const input = strictInput(DiagramVerifyInputSchema)["~standard"];
  for (const value of [
    { diagrams: [{ id: "x", source: "flowchart LR\nA --> B", path: "/etc/passwd" }] },
    { diagrams: [{ id: "x", source: "flowchart LR\nA --> B" }], config: {} },
    { diagrams: [{ id: "x", source: { path: "/tmp/file" } }] },
  ])
    assert.ok("issues" in input.validate(value));
  assert.ok(
    "value" in
      input.validate({ diagrams: [{ id: "x", source: "%%{init: {}}%%\nflowchart LR\nA --> B" }] }),
  );
});
