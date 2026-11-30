import * as Id from "@abracode/contracts/identities";
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { permittedTools } from "../../src/opencode/role-policy.ts";
test("worker tool allowlists deny management, arbitrary delegation and Explore shell", () => {
  for (const role of ["explore", "apply", "review"] as const) {
    const allow = permittedTools(role);
    assert.equal(allow.has(Id.ToolName.make("abra_work_approve")), false);
    assert.equal(allow.has(Id.ToolName.make("abra_work_finish")), false);
    assert.equal(allow.has(Id.ToolName.make("abra_work_create")), false);
    assert.equal(allow.has(Id.ToolName.make("abra_work_diagnostics")), false);
    assert.equal(allow.has(Id.ToolName.make("task")), false);
  }
  assert.equal(permittedTools("explore").has(Id.ToolName.make("bash")), false);
  assert.equal(permittedTools("review").has(Id.ToolName.make("write")), false);
  assert.equal(permittedTools("apply").has(Id.ToolName.make("bash")), true);
});
