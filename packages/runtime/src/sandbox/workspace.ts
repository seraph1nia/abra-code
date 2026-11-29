import { Effect } from "effect";
import { AbsolutePath } from "@abracode/contracts/identities";
import type { PreparedAgent } from "@abracode/agents";
import { workerPermissions } from "../opencode/role-policy.ts";
import { CrewError, type Execution, type Role } from "../domain.ts";

export const actorLocation = { directory: AbsolutePath.make("/workspace") };
export const nativeWorkerConfig = Effect.fn("Sandbox.nativeWorkerConfig")(function* (
  e: Execution,
  role: Role,
  prepared: PreparedAgent,
) {
  const selected = e.configuration_snapshot!;
  const agents =
    role === "explore" || role === "apply"
      ? (["explore", "apply"] as const).map((r) => {
          const profile = selected.definitions![r];
          return { role: r, profile, name: selected.workers[r]?.agent ?? profile.id };
        })
      : [{ role, profile: prepared.profile, name: prepared.native_agent }];
  if (new Set(agents.map((a) => a.name)).size !== agents.length)
    return yield* new CrewError("SANDBOX_ASSIGNMENT", "Coding roles need distinct native agents");
  return {
    agent: Object.fromEntries(
      agents.map((a) => [
        a.name,
        {
          description: a.profile.description,
          mode: a.profile.mode,
          prompt: a.profile.system,
          permissions: workerPermissions(a.role, a.profile, e.openspec_change, [
            actorLocation.directory,
          ]),
        },
      ]),
    ),
  };
});
