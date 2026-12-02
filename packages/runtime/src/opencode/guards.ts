import { NativeAccessError } from "../errors.ts";
import { toToolError } from "@abracode/agents/tool-boundary";
import { policyAllows, leadAllows } from "./role-policy.ts";
import { Effect } from "effect";
import type { Context } from "@opencode/plugin/effect/plugin";
import type { Controller } from "../workflow/controller.ts";
import { nativeSession } from "./native-call.ts";
import { assertActiveLead } from "./session-authority.ts";
// These controller tools take arbitrary host paths. Team controllers use the
// operator's repository declarations and the scoped work, report and search APIs.
const hostSources = new Set(["read", "glob", "grep", "list"]);
export function installGuards(
  ctx: Context,
  controller: Controller,
  provide: <A, E>(effect: Effect.Effect<A, E>) => Effect.Effect<A, E> = (effect) => effect,
  teamWorkspace = false,
) {
  return Effect.gen(function* () {
    yield* ctx.session.hook("prompt", (event) =>
      Effect.gen(function* () {
        if (
          yield* controller.leads.prompt(
            event.sessionID,
            event.messageID,
            event.prompt.text,
            event.delivery,
          )
        ) {
          if (
            event.prompt.files?.length ||
            event.prompt.agents?.length ||
            event.prompt.skills?.length
          )
            return yield* new NativeAccessError(
              "LEAD_PROMPT",
              "Lead prompts cannot attach files, agents or skills",
            );
          const native = yield* nativeSession(ctx).get({ sessionID: event.sessionID });
          if (
            native.location.directory !== controller.queries.settings.home ||
            native.agent !== "project-lead"
          )
            return yield* new NativeAccessError(
              "LEAD_SESSION",
              "Managed lead moved or changed agent. Talk to Abra.",
            );
          return;
        }
        const assignment = yield* controller.queries.assignment(event.sessionID);
        if (assignment)
          return yield* new NativeAccessError(
            "WORKER_ACTOR_ONLY",
            "Task prompts belong to the assigned AX Task.",
          );
      }).pipe(Effect.orDie, provide),
    );
    yield* ctx.session.hook("context", (event) =>
      Effect.gen(function* () {
        if (teamWorkspace) {
          for (const name of hostSources) delete event.tools[name];
        }
        const lead = yield* controller.leads.principal(event.sessionID);
        if (lead || event.agent === "project-lead") {
          const activeLead = yield* assertActiveLead(controller, event.sessionID, event.agent, {
            lead,
            code: "LEAD_STALE",
            message: "Current registered lead required",
          });
          if (
            event.model.providerID !== activeLead.model.providerID ||
            event.model.id !== activeLead.model.id ||
            (event.model.variant ?? "default") !== (activeLead.model.variant ?? "default")
          )
            return yield* new NativeAccessError(
              "LEAD_MODEL",
              "Lead must use its captured model selection",
            );
          for (const name of Object.keys(event.tools))
            if (!leadAllows(name)) delete event.tools[name];
          return;
        }
        const e = yield* controller.queries.assignment(event.sessionID);
        if (e)
          return yield* new NativeAccessError(
            "WORKER_ACTOR_ONLY",
            "Task sessions belong to the assigned AX Task.",
          );
        if (event.agent === "abra") {
          for (const key of Object.keys(event.tools))
            if (!policyAllows("supervisor", key)) delete event.tools[key];
        }
      }).pipe(Effect.orDie, provide),
    );
    yield* ctx.shell.hook("create.before", (event) =>
      Effect.sync(() => {
        delete event.env.ABRACODE_SERVER_PASSWORD;
        delete event.env.OPENCODE_PASSWORD;
        delete event.env.OPENCODE_SERVER_PASSWORD;
      }).pipe(Effect.orDie, provide),
    );
    // Permission actions can represent capabilities such as external_directory, distinct
    // from tool names. The native edit action supplies concrete resource paths; patch
    // contents, moves and resolved symlinks are checked at execute.before.
    yield* ctx.permission.hook("evaluate", (event) =>
      Effect.gen(function* () {
        if (event.effect === "deny" || event.action !== "edit" || event.source?.type !== "tool")
          return;
        const deny = () => {
          event.effect = "deny";
          event.message = "Managed session cannot edit this resource";
        };
        if (event.agent === "abra" || event.agent === "project-lead") return deny();
        const assigned = yield* controller.queries.assignment(event.sessionID);
        if (!assigned) {
          if (yield* controller.leads.principal(event.sessionID)) deny();
          return;
        }
        return deny();
      }).pipe(
        Effect.catch(() =>
          Effect.sync(() => {
            event.effect = "deny";
            event.message = "Cannot verify managed session edit authority";
          }),
        ),
        provide,
      ),
    );
    yield* ctx.tool.hook("execute.before", (event) =>
      Effect.gen(function* () {
        if (teamWorkspace && hostSources.has(event.tool))
          return yield* new NativeAccessError(
            "TEAM_SOURCE",
            "Use this team's configured repositories and scoped work tools",
          );
        const lead = yield* controller.leads.principal(event.sessionID);
        if (lead || event.agent === "project-lead") {
          yield* assertActiveLead(controller, event.sessionID, event.agent, {
            lead,
            allowed: leadAllows(event.tool),
            code: "LEAD_FORBIDDEN",
            message: "Project lead tool is outside its management scope",
          });
          return;
        }
        const e = yield* controller.queries.assignment(event.sessionID);
        if (!e) {
          if (event.agent === "abra" && !policyAllows("supervisor", event.tool))
            return yield* new NativeAccessError(
              "WORKER_TOOL",
              `supervisor cannot use ${event.tool}`,
            );
          return;
        }
        return yield* new NativeAccessError(
          "WORKER_ACTOR_ONLY",
          "Task tools belong to the assigned AX Task.",
        );
      }).pipe(
        Effect.mapError((error) => toToolError(error.code, error.message)),
        provide,
      ),
    );
  });
}
