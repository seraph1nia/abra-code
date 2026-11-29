import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Visibility } from "../../src/visibility/read-model.ts";
import { fixture } from "../fixtures.ts";
import { run } from "../effects.ts";

test("discovery bounds are checked before observation and do not silently clamp invalid requests", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const view = new Visibility(f.controller);
  for (const query of [{ limit: 51 }, { limit: 0 }, { offset: -1 }, { search: "x".repeat(257) }]) {
    await assert.rejects(run(view.find(query)), /Work discovery/);
  }
  const page = await run(view.find({ offset: 200, state: "closed" }));
  assert.equal(page.total, 0);
  assert.equal(page.entries.length, 0);
  assert.equal(page.next_offset, undefined);
});
