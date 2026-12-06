import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { textDecisionRequest } from "../../experiments/opencode-decisions.ts";

test("builds a native Jev request with the caller's text and questions", () => {
  const request = textDecisionRequest("Is the office open?", [
    {
      type: "choice",
      name: "language",
      instructions: "Identify the language of the text.",
      choices: [{ value: "English" }, { value: "Dutch" }],
    },
  ]);
  assert.deepEqual(request.model, { providerID: "opencode", id: "jev-1.13-free" });
  assert.deepEqual(request.input, [{ type: "text", text: "Is the office open?" }]);
  assert.equal(request.questions[0]?.name, "language");
});
