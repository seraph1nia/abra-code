import assert from "node:assert/strict";
import { Effect, Schema } from "effect";
import { test } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import type { Records } from "../../src/storage/store.ts";
import type { Project } from "../../src/domain.ts";
import type { Finalization } from "../../src/workflow/finishing/pipeline.ts";
import { VerifiedEvidenceSchema } from "../../src/workflow/evidence.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { run } from "../effects.ts";

// Compile through the actual storage read and lifecycle command interfaces.
export function lifecycleContract(
  e: NonNullable<Effect.Success<ReturnType<Records["execution"]>>>,
  finishing: Finalization,
  project: Project,
) {
  const effects = [];
  if (e.current_phase === "archiving") {
    const objects: Id.AbsolutePath = e.object_directory;
    const fingerprint: Id.Fingerprint = e.verification_receipt.fingerprint;
    void objects;
    void fingerprint;
    effects.push(finishing.archive(e, project));
    // @ts-expect-error Archive cannot consume a snapshot lacking its object repository.
    effects.push(finishing.archive({ ...e, object_directory: undefined }, project));
    // @ts-expect-error Archive cannot consume a snapshot lacking independent Review.
    effects.push(finishing.archive({ ...e, review_receipt: undefined }, project));
  }
  if (e.current_phase === "awaiting_merge") {
    const delivered: Id.Commit = e.delivered_commit;
    void delivered;
  }
  // @ts-expect-error Preparation/recovery snapshots have not established verification evidence.
  effects.push(finishing.archive(e, project));
  return effects;
}

test("missing phase evidence is refused before storage effects and projections reject explicit undefined", async () => {
  const f = await retainedExecution({
    current_phase: "planning",
    object_directory: Id.AbsolutePath.make("/fixture/objects"),
    base_commit: Id.Commit.make("a".repeat(40)),
    target_branch: Id.BranchName.make("main"),
  });
  const before = await run(f.records.export);
  await assert.rejects(
    run(f.records.commitOwned(f.execution, { current_phase: "archiving" })),
    /successful verification/,
  );
  assert.deepEqual(await run(f.records.export), before);
  assert.equal(
    Schema.is(VerifiedEvidenceSchema)({
      ...f.execution,
      plan_fingerprint: "plan",
      verification_receipt: undefined,
      review_receipt: undefined,
    }),
    false,
  );
});
