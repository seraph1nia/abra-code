import { isNativeAxEnvironment } from "../config/contracts.ts";
import { AbsolutePath } from "@abracode/contracts/identities";
import { CrewError, type ManagedExecution, type Project } from "../domain.ts";
import { Effect } from "effect";
import { mkdir, realpath } from "../filesystem.ts";
import { join } from "node:path";
import type { Runtime } from "../opencode/runtime.ts";
import type { Git } from "./repository.ts";
import type { RepositorySources } from "./source.ts";

export type WorkspaceField = "object_directory" | "base_commit" | "target_branch" | "retirement";
type SaveWorkspace<E extends ManagedExecution> = (
  candidate: E,
  fields: readonly WorkspaceField[],
) => Effect.Effect<E, CrewError>;
export class Workspaces {
  constructor(
    private git: Git,
    private sources: RepositorySources,
    private runtime: Pick<Runtime, "coding">,
    private objectsRoot: AbsolutePath,
  ) {}
  preflight = Effect.fn("Workspaces.preflight")(
    { self: this },
    function* (_p: Project, e: ManagedExecution): Effect.fn.Return<void, CrewError> {
      if (
        !e.object_directory ||
        !e.base_commit ||
        (yield* this.git.run(e.object_directory, ["rev-parse", "--is-bare-repository"])) !== "true"
      )
        return yield* new CrewError(
          "OBJECT_STORE",
          "The retained bare object repository is unavailable",
        );
      return;
    },
  );
  provision<E extends ManagedExecution>(p: Project, execution: E, save: SaveWorkspace<E>) {
    return Effect.gen({ self: this }, function* () {
      let e = execution;
      if (!e.configuration_snapshot?.sandbox || !this.runtime.coding)
        return yield* new CrewError(
          "SANDBOX_UNAVAILABLE",
          "Managed workers require qualified AX coding_execution configuration and its authenticated controller route; configure the repository and retry provisioning",
        );
      if (!isNativeAxEnvironment(e.configuration_snapshot.sandbox))
        return yield* new CrewError(
          "LEGACY_RUNTIME_DRAIN",
          "Use the prior runtime version to drain live legacy owners. This version cannot manage their resources; retained evidence remains readable.",
        );
      yield* this.git.validate(p);
      const directory = AbsolutePath.make(join(this.objectsRoot, e.execution_id + ".git"));
      if (e.object_directory && e.object_directory !== directory)
        return yield* new CrewError("OBJECT_STORE", "The retained object repository changed");
      if (!e.base_commit) {
        const base = yield* this.sources.base(p, e.execution_id);
        e = yield* save({ ...e, base_commit: base.commit, target_branch: base.target_branch }, [
          "base_commit",
          "target_branch",
        ]);
      }
      yield* mkdir(directory, { recursive: true, mode: 0o700 });
      if ((yield* realpath(directory)) !== directory)
        return yield* new CrewError(
          "OBJECT_STORE",
          "Controller Git repository path has been redirected",
        );
      yield* this.git.run(directory, ["init", "--bare", "--quiet"]);
      yield* this.git.run(directory, [
        "fetch",
        "--no-tags",
        "--no-write-fetch-head",
        p.path,
        e.base_commit! + ":refs/abra/base",
      ]);
      return yield* save({ ...e, object_directory: directory }, ["object_directory"]);
    });
  }
  retire<E extends ManagedExecution>(_p: Project, e: E, save: SaveWorkspace<E>) {
    return Effect.gen({ self: this }, function* () {
      if (!(e.workflow_policy === "research-only" ? e.report_receipt : e.delivery_receipt))
        return yield* new CrewError("DELIVERY_REQUIRED", "No verified preservation receipt");
      if (!e.setup) {
        if (!this.runtime.coding)
          return yield* new CrewError(
            "SANDBOX_UNAVAILABLE",
            "Reconnect AX to retire the issue Tasks",
          );
        yield* this.runtime.coding.retire(e);
      }
      return yield* save({ ...e, retirement: { actors: "confirmed" } }, ["retirement"]);
    });
  }
}
