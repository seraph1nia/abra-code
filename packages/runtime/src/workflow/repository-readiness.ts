import type {
  ReadinessFact,
  RepositoryReadinessQuery,
} from "@abracode/contracts/web/repository-readiness";
import { Effect } from "effect";
import type { Config, Project } from "../domain.ts";
import { CrewError } from "../domain.ts";
import type { Records } from "../storage/store.ts";
import { diagnoseAx, type AxDiagnostic } from "../sandbox/ax-doctor.ts";
import { capacityBlockers } from "./capacity.ts";
import { initialRole } from "./worker-assignment.ts";
import { codingPolicy } from "../config/policy.ts";
import { validateDispatch } from "../config/dispatch.ts";
import type { ExternalReadinessContext } from "./read-model/snapshot.ts";

type Fact = typeof ReadinessFact.Type;
type Query = typeof RepositoryReadinessQuery.Type;

function axFact(result: AxDiagnostic): Fact {
  const capacity = result.code === "AX_CAPACITY_WAIT";
  const qualification = result.code === "AX_PROFILE_UNQUALIFIED";
  const missing =
    qualification || result.code === "AX_LOCAL_MISSING" || result.code === "AX_LOCAL_STOPPED";
  return {
    prerequisite: result.check,
    status: capacity ? "waiting" : missing ? "blocked" : "unavailable",
    owner: capacity ? "AX worker pool" : "Installation operator",
    consequence: capacity
      ? "New work is waiting for a worker."
      : qualification
        ? "This workload cannot use the selected environment."
        : "Worker availability for this repository cannot be confirmed.",
    next_action: qualification
      ? "Run pnpm ax:qualify with the enrolled environment and its workload probes, then refresh."
      : result.message,
  };
}

export const repositoryReadiness = Effect.fn("Queries.repositoryReadiness")(function* (
  config: Config,
  records: Records,
  project: Project,
  query: Query,
  context: ExternalReadinessContext,
  observe: typeof diagnoseAx = diagnoseAx,
) {
  const facts: Fact[] = [];
  const setup = (prerequisite: string, consequence: string, next_action: string) =>
    facts.push({
      prerequisite,
      status: "blocked",
      owner: "Repository maintainer",
      consequence,
      next_action,
    });
  const digest = context.declarations.digests.get(project.id);
  if (context.declarations.error) {
    facts.push({
      prerequisite: "Repository declaration",
      status: "unavailable",
      owner: "Installation operator",
      consequence: "Admission cannot confirm the selected repository configuration.",
      next_action: "Run pnpm config:validate and refresh.",
    });
  } else if (!digest || digest !== project.declaration_digest) {
    setup(
      "Repository declaration",
      "New work cannot start with this registration.",
      "Review the repository in abracode.yaml and run pnpm config:apply.",
    );
  }
  const policy = yield* Effect.try({
    try: () => {
      codingPolicy(project, query.workflow);
      validateDispatch(config, project.dispatch);
    },
    catch: CrewError.from,
  }).pipe(Effect.result);
  if (policy._tag === "Failure") {
    setup(
      "Workflow policy",
      policy.failure.message,
      "Review the repository quality and dispatch settings for this workflow.",
    );
  }
  if (query.workflow === "full-openspec" && !project.openspec)
    setup(
      "OpenSpec configuration",
      "Full OpenSpec work needs a planning schema.",
      "Ask Abra to prepare repository setup, then review and deliver it.",
    );
  if (query.workflow !== "research-only" && !project.verification.length)
    setup(
      "Verification commands",
      "The fix needs independent checks before Review.",
      "Choose the repository's check commands and ask Abra to register them.",
    );
  if (!project.coding_execution) {
    facts.push({
      prerequisite: "AX environment",
      status: "blocked",
      owner: "Installation operator",
      consequence: "There is no environment for managed workers.",
      next_action:
        "Enroll and qualify an AX environment, configure coding_execution and run pnpm config:apply.",
    });
  } else {
    const environment = project.coding_execution;
    const diagnostics = yield* Effect.tryPromise({
      try: () => observe(environment, undefined, query.workflow),
      catch: CrewError.from,
    }).pipe(
      Effect.orElseSucceed((): AxDiagnostic[] => [
        {
          check: "AX diagnostics",
          ready: false,
          message: "Run pnpm doctor to inspect the configured environment and refresh.",
        },
      ]),
    );
    facts.push(...diagnostics.filter((result) => !result.ready).map(axFact));
  }
  const capacity = yield* Effect.all([
    records.capacityRecords(),
    records.campaignCommandReservation,
  ]).pipe(Effect.result);
  if (capacity._tag === "Failure" || capacity.success[0].diagnostics.length) {
    facts.push({
      prerequisite: "Worker capacity",
      status: "unavailable",
      consequence: "A free execution slot cannot be confirmed.",
      owner: "Installation operator",
      next_action: "Inspect retained record diagnostics with pnpm doctor and refresh.",
    });
  } else {
    const [scan, reservation] = capacity.success;
    for (const blocker of capacityBlockers(
      config,
      project,
      [...scan.executions, ...scan.setups],
      initialRole(query.workflow),
      true,
      undefined,
      reservation,
    ))
      facts.push({
        prerequisite: "Worker capacity",
        status: "waiting",
        owner: "Controller",
        consequence: blocker.message,
        next_action: "Inspect active work in Work → Capacity and refresh after a slot is released.",
      });
  }
  return { ...query, facts };
});
