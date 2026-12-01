import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { diagnoseAx } from "../../src/sandbox/ax-doctor.ts";
import { CrewError } from "../../src/errors.ts";
import { axFixtureEnvironment } from "../helpers/ax-fixture.ts";

test("AX doctor continues independent readiness observations without work or repair", async () => {
  for (const failure of [undefined, "setup", "access", "inputs", "resources", "qualification"]) {
    const seen: string[] = [];
    const check = (name: string) => async () => {
      seen.push(name);
      if (failure === name)
        throw new CrewError("AX_BLOCKED", "Scoped observation denied; repair enrollment");
    };
    const result = await diagnoseAx(axFixtureEnvironment, {
      setup: check("setup"),
      access: check("access"),
      inputs: check("inputs"),
      resources: check("resources"),
      qualification: check("qualification"),
    });
    assert.equal(result.length, 6);
    assert.equal(
      result.filter((r) => !r.ready).length,
      !failure ? 0 : failure === "qualification" ? 2 : 1,
    );
    assert.deepEqual(seen, [
      "setup",
      "access",
      "inputs",
      "resources",
      "qualification",
      "qualification",
    ]);
    assert.ok(result.filter((r) => r.ready).every((r) => r.message.includes("untested")));
  }
});
