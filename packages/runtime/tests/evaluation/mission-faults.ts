import { Effect, Schedule } from "effect";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CrewError, type ManagedExecution } from "../../src/domain.ts";
import type { CampaignCheckRecord } from "../../src/work/campaign-check.ts";

export const missionRetirementFault = Effect.fn("MissionFixture.retirementFault")(function* (
  check: CampaignCheckRecord,
) {
  if (process.env.ABRACODE_MISSION_PROFILE !== "recovery" || !check.custody.stop_requested) return;
  const output = process.env.ABRACODE_TEST_EVIDENCE_DIR;
  if (!output)
    return yield* new CrewError("FIXTURE_EVIDENCE", "Retirement fault requires external evidence");
  const marker = join(output, "retirement-fault.json");
  if (existsSync(marker)) return;
  yield* Effect.try({
    try: () =>
      writeFileSync(
        marker,
        JSON.stringify({
          operation_id: check.operation_id,
          actor_uid: check.custody.actor?.uid,
          input_hash: check.input_hash,
        }) + "\n",
        { flag: "wx", mode: 0o600 },
      ),
    catch: CrewError.from,
  });
  yield* Effect.sync(() => existsSync(marker + ".release")).pipe(
    Effect.repeat({ until: Boolean, schedule: Schedule.spaced("100 millis") }),
    Effect.timeoutOrElse({
      duration: "30 seconds",
      orElse: () =>
        Effect.fail(
          new CrewError("FIXTURE_DEADLINE", "Retirement acknowledgement release was not observed"),
        ),
    }),
  );
});

/** Invoked only by the explicitly instrumented disposable installation. */
export const missionPublicationFault = Effect.fn("MissionFixture.publicationFault")(function* (
  point: "before" | "after",
  e: ManagedExecution,
) {
  const profile = process.env.ABRACODE_MISSION_PROFILE;
  if (
    (point === "before" ? profile !== "preflight-drift" : profile !== "postflight-drift") ||
    !e.intent?.description.includes("mission-fixture-version:A2")
  )
    return;
  const output = process.env.ABRACODE_TEST_EVIDENCE_DIR;
  if (!output)
    return yield* new CrewError(
      "FIXTURE_EVIDENCE",
      "Publication fault requires its owned external evidence directory",
    );
  const marker = join(output, "publication-fault-" + point + ".json");
  const admitted = yield* Effect.try({
    try: () => {
      if (existsSync(marker)) return false;
      writeFileSync(
        marker,
        JSON.stringify({
          point,
          issue_id: e.issue_id,
          execution_id: e.execution_id,
          generation: e.control_generation,
          commit: e.finishing?.publication?.commit,
        }) + "\n",
        { flag: "wx", mode: 0o600 },
      );
      return true;
    },
    catch: CrewError.from,
  });
  if (!admitted) return;
  yield* Effect.sync(() => existsSync(marker + ".release")).pipe(
    Effect.repeat({ until: Boolean, schedule: Schedule.spaced("100 millis") }),
    Effect.timeoutOrElse({
      duration: "30 seconds",
      orElse: () =>
        Effect.fail(
          new CrewError("FIXTURE_DEADLINE", "Publication fault release was not observed"),
        ),
    }),
  );
});
