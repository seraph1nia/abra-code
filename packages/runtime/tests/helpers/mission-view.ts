import { Schema } from "effect";
import { MissionView } from "@abracode/contracts/web/missions";

/** Matched display snapshots only; this fixture grants no native stage authority. */
export function missionView(partial = false) {
  const member = (
    key: string,
    issue_id: string,
    repository_id: string,
    title: string,
    dependencies: string[],
    base_checkpoint = "initial",
  ) => ({
    key,
    issue_id,
    repository_id,
    title,
    dependencies,
    base_checkpoint,
    phase: "not_started",
    status: "open",
    owner: "controller",
    verified: false,
    reviewed: false,
    cleanup: "not_started",
    blocker: "Previous stage needs independent compatibility acceptance",
  });
  const expand = {
    ...member("api-expand", "abra-web", "api", "Expand API identity", []),
    phase: partial ? "completed" : "awaiting_plan_approval",
    status: partial ? "closed" : "in_progress",
    owner: partial ? "controller" : "human",
    blocker: partial ? undefined : "Approve the exact API expansion scope",
    ...(partial
      ? {
          base: "a".repeat(40),
          delivered: "b".repeat(40),
          verified: true,
          reviewed: true,
          cleanup: "confirmed",
        }
      : {}),
  };
  const check = {
    operation_id: "campaign-check-fixture",
    generation: 0,
    input_hash: "c".repeat(64),
    state: "retired",
    accepted: false,
    error: "COMPATIBILITY_FAILED",
    stop_requested: false,
  };
  const stage = (key: string, ordinal: number, members: unknown[]) => ({
    key,
    ordinal,
    oracle_digest: "d".repeat(64),
    history: [],
    vector: [],
    commands: [],
    members,
  });
  return Schema.decodeUnknownSync(MissionView)({
    id: "mission-canvas-fixture",
    controller_id: "e".repeat(64),
    goal: "Expand API identity, migrate SDK and consumer, then remove the legacy field",
    acceptance: [
      "All seven positive compatibility combinations pass",
      "The later API contract issue starts from exact delivered A1",
    ],
    observed_at: "2026-12-04T10:00:00Z",
    revision: partial ? "2" : "1",
    enabled: true,
    freshness: { state: "observed" },
    repositories: ["api", "sdk", "consumer"].map((repository_id) => ({
      repository_id,
      head: "a".repeat(40),
      ref: "refs/heads/main",
    })),
    stages: [
      {
        ...stage("expand", 0, [expand]),
        ...(partial
          ? {
              history: [check],
              vector: [
                {
                  repository_id: "api",
                  head: "b".repeat(40),
                  tree: "f".repeat(40),
                  ref: "refs/heads/work/abra-web",
                },
              ],
              commands: [
                {
                  exit: 1,
                  output: "External consumer compatibility assertion failed",
                  timed_out: false,
                  overflow: false,
                  mutated: false,
                },
              ],
            }
          : {}),
      },
      stage("migrate", 1, [
        member("sdk-migrate", "abra-sdk", "sdk", "Migrate SDK identity", ["abra-web"]),
        member("consumer-migrate", "abra-consumer", "consumer", "Migrate consumer identity", [
          "abra-sdk",
        ]),
      ]),
      stage("contract", 2, [
        member(
          "api-contract",
          "abra-contract",
          "api",
          "Remove legacy API identity",
          ["abra-consumer"],
          "migrate",
        ),
      ]),
    ],
  });
}
