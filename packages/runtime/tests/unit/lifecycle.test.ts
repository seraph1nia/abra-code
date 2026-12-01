import { canTransition } from "../../src/workflow/transitions.ts";
import * as Id from "@abracode/contracts/identities";
import { run } from "../effects.ts";
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture } from "../fixtures.ts";

test("onboards three independent repositories, preserving instructions and stable identity", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  assert.equal((await run(f.records.projects)).length, 3);
  const p = (await run(f.records.project(Id.RepositoryId.make("api"))))!;
  await writeFile(join(p.path, "AGENTS.md"), "Existing instructions");
  await assert.rejects(
    run(
      f.onboarding.inspect({
        ...p,
        coding_execution: {
          mode: "substrate",
          state_directory: "/fixture",
          template: "worker-" + "a".repeat(48),
        },
      } as never),
    ),
    /AX execution configuration/,
  );
  const r = await run(f.onboarding.inspect({ ...p, coding_execution: undefined }));
  assert.equal(r.inspection.agents_md, true);
  assert.equal(r.project.path, p.path);
  await assert.rejects(
    run(
      f.onboarding.register({
        ...p,
        coding_execution: undefined,
        id: Id.RepositoryId.make("duplicate"),
      }),
    ),
    /already registered/,
  );
});
test("cross-repository dependency readiness and deterministic priority", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  f.seed.named(Id.IssueId.make("abra-1"), Id.RepositoryId.make("api"));
  f.seed.named(Id.IssueId.make("abra-2"), Id.RepositoryId.make("frontend"), [
    Id.IssueId.make("abra-1"),
  ]);
  f.seed.named(Id.IssueId.make("abra-3"), Id.RepositoryId.make("worker"), [
    Id.IssueId.make("abra-2"),
  ]);
  assert.deepEqual(
    (await run(f.controller.queries.ready())).filter((x) => x.eligible).map((x) => x.issue.id),
    ["abra-1"],
  );
  await assert.rejects(
    run(f.controller.execution.start(Id.IssueId.make("abra-2"))),
    (error) =>
      (
        error as {
          code: string;
        }
      ).code === "NOT_READY",
  );
  assert.equal(
    (await run(f.controller.queries.ready()))
      .find((x) => x.issue.id === "abra-2")!
      .dependencies.map(
        (d) =>
          (
            d as {
              id: string;
            }
          ).id,
      )
      .join(","),
    "abra-1",
  );
});

test("recovery can resume only its retained phase or the requested corrective action", () => {
  const halted = { current_phase: "blocked", resume_phase: "verifying" } as const;
  assert.ok(canTransition(halted, "verifying"));
  assert.equal(canTransition(halted, "applying"), false);
  assert.ok(canTransition(halted, "applying", "review_retry"));
  assert.equal(canTransition({ ...halted, stop_status: "requested" }, "verifying"), false);
  assert.equal(canTransition(halted, "cleaning"), false);
  assert.equal(canTransition({ current_phase: "queued" }, "completed"), false);
});
