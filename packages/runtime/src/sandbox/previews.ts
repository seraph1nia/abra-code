import { selectAssignment, assignmentRole, type Route } from "./assignments.ts";
import { Effect } from "effect";
import type { IssueId, SessionId } from "@abracode/contracts/identities";
import type { PreviewStatus } from "@abracode/contracts/web/preview";
import type { Execution, CrewError } from "../domain.ts";
import type { Records } from "../storage/store.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import { Substrate } from "./substrate.ts";
import { PreviewGateway } from "./preview-gateway.ts";

/** Observes current writers; owns no process or native lifecycle authority. */
export class SandboxPreviews {
  private readonly gateway = new PreviewGateway();
  constructor(
    private readonly records: Records,
    private readonly stopping: (session: SessionId) => boolean,
    private readonly substrate: (environment: Route["environment"]) => Substrate,
  ) {}
  close() {
    return this.gateway.close();
  }
  revoke(session: SessionId) {
    this.gateway.revoke(session);
  }
  status = (issue: IssueId): Effect.Effect<typeof PreviewStatus.Type, CrewError> =>
    Effect.gen({ self: this }, function* () {
      const context = yield* Effect.context<never>();
      const e = yield* this.records.execution(issue);
      const port = e?.configuration_snapshot?.sandbox?.preview_port;
      if (!port)
        return {
          state: "unconfigured" as const,
          message:
            "Declare coding_execution.preview_port for new work, then start the dev server in its sandbox.",
        };
      const selected =
        e?.sandbox_actor?.current &&
        selectAssignment(e, e.sandbox_actor.current.assignment.session_id);
      const route = selected?.kind === "worker" ? selected.route : undefined;
      const eligible = (current: Execution | undefined) => {
        const writer = current?.sandbox_actor?.current;
        return !!(
          current &&
          writer &&
          route &&
          !current.stop_status &&
          current.current_phase !== "completed" &&
          !writer.stopped &&
          !writer.retired &&
          ["explore", "apply"].includes(assignmentRole(writer.assignment)) &&
          current.control_generation === route.assignment.generation &&
          current.execution_id === route.assignment.execution_id &&
          canonicalJSON(writer.assignment) === canonicalJSON(route.assignment) &&
          current.configuration_snapshot?.sandbox?.preview_port === port &&
          !this.stopping(writer.assignment.session_id)
        );
      };
      if (!route || !eligible(e))
        return {
          state: "inactive" as const,
          message:
            "Preview requires the current running writer. Resume work explicitly before previewing; Review and verification actors are not exposed.",
        };
      const substrate = this.substrate(route.environment);
      const actor = {
        name: route.name,
        uid: route.assignment.actor_uid,
        ...(route.ax && { ax: route.ax }),
      };
      const validate = async () => {
        const current = await Effect.runPromiseWith(context)(this.records.execution(issue));
        if (!eligible(current)) throw new Error("Writer assignment no longer eligible");
      };
      const result = yield* Effect.tryPromise(async (signal) => {
        await validate();
        await substrate.assertRunning(actor);
        await validate();
        signal.throwIfAborted();
        const url = await this.gateway.address({
          key: route.assignment.session_id,
          validate,
          connect: (signal) => substrate.previewTunnel(actor, port, signal),
        });
        try {
          signal.throwIfAborted();
          await validate();
        } catch (error) {
          this.gateway.revoke(route.assignment.session_id);
          throw error;
        }
        const reachable = await this.gateway.reachable(url, signal);
        return { url, reachable };
      }).pipe(Effect.timeout("7 seconds"), Effect.result);
      if (result._tag === "Failure") {
        this.gateway.revoke(route.assignment.session_id);
        return {
          state: "unavailable" as const,
          message:
            "Writer identity or Substrate transport unavailable. Check the actor and controller CONNECT route, reconcile external changes, then retry. Preview never resumes work.",
        };
      }
      return result.success.reachable
        ? {
            state: "configured" as const,
            url: result.success.url,
            message: "App server responded. If the preview stays blank, open it in your browser.",
          }
        : {
            state: "unavailable" as const,
            url: result.success.url,
            message:
              "App server did not respond. Start it on 0.0.0.0 at the declared port and check Substrate CONNECT, then refresh Preview.",
          };
    });
}
