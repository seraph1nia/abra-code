import { NativeAccessError } from "../errors.ts";
import { toToolError } from "@abracode/agents/tool-boundary";
import { policyAllows, leadAllows } from "./role-policy.ts";
import { SessionId } from "@abracode/contracts/identities";
import { Effect } from "effect";
import type { Context } from "@opencode/plugin/effect/plugin";
import { CrewError, type Execution, type Role } from "../domain.ts";
import type { Controller } from "../workflow/controller.ts";
import { isActiveWorker, historicalWorkers } from "../workflow/worker-assignment.ts";
import { messageRequests, requiresResponse } from "@abracode/contracts/workflow/message-contracts";
import { nativeSession } from "./native-call.ts";
import { assertActiveLead } from "./session-authority.ts";
export function workerFor(controller: Controller, sessionID: SessionId) {
  return controller.queries.assignment(sessionID);
}
export function roleFor(e: Execution, id: SessionId): Role {
  const retained = historicalWorkers(e).find((s) => s.id === id);
  if (retained) return retained.role;
  return e.research_session_id === id
    ? "research"
    : e.review_session_id === id
      ? "review"
      : e.apply_session_id === id
        ? "apply"
        : e.session_intent?.id === id
          ? e.session_intent.role
          : "explore";
}
export { permittedTools } from "./role-policy.ts";
/** A native queue flag or client metadata is not controller ownership. */
export function requireOwnedPrompt(
  e: Execution,
  session: SessionId,
  message: import("@abracode/contracts/identities").MessageId,
) {
  const role = roleFor(e, session);
  const retained = messageRequests(e.messages).find(
    (m) => m.prompt_id === message || m.response_recovery?.prompt_id === message,
  );
  const recovery =
    retained?.response_recovery?.prompt_id === message ? retained.response_recovery : undefined;
  const intent =
    retained && recovery
      ? {
          ...retained,
          prompt_id: recovery.prompt_id,
          prompt: recovery.prompt,
          delivery: "queue" as const,
        }
      : retained;
  if (
    (intent
      ? intent.generation !== e.control_generation ||
        intent.assignment_id !== e.prompt_id ||
        intent.recipient_session_id !== session ||
        intent.role !== role ||
        (recovery &&
          (!["admission_uncertain", "admitted"].includes(recovery.status) ||
            (recovery.status === "admission_uncertain" && !requiresResponse(intent)))) ||
        !["admission_uncertain", "admitted", "acknowledged", "answered"].includes(intent.status)
      : e.prompt_id !== message || e.worker_context_id !== message) ||
    !isActiveWorker(e, session, { role })
  )
    throw new NativeAccessError(
      "WORKER_PROMPT_ONLY",
      "Managed workers accept only controller-owned prompts. Talk to Abra.",
    );
  return intent;
}
export const requireOwnedPromptEffect = (...args: Parameters<typeof requireOwnedPrompt>) =>
  Effect.try({ try: () => requireOwnedPrompt(...args), catch: CrewError.from });
export function installGuards(
  ctx: Context,
  controller: Controller,
  provide: <A, E>(effect: Effect.Effect<A, E>) => Effect.Effect<A, E> = (effect) => effect,
) {
  return Effect.gen(function* () {
    yield* ctx.session.hook("prompt", (event) =>
      Effect.gen(function* () {
        if (
          yield* controller
            .lead()
            .prompt(event.sessionID, event.messageID, event.prompt.text, event.delivery)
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
        const assignment = yield* workerFor(controller, event.sessionID);
        if (assignment)
          return yield* new NativeAccessError(
            "WORKER_ACTOR_ONLY",
            "Task prompts belong to the assigned Substrate actor.",
          );
      }).pipe(Effect.orDie, provide),
    );
    yield* ctx.session.hook("context", (event) =>
      Effect.gen(function* () {
        const lead = yield* controller.lead().principal(event.sessionID);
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
        const e = yield* workerFor(controller, event.sessionID);
        if (e)
          return yield* new NativeAccessError(
            "WORKER_ACTOR_ONLY",
            "Task sessions belong to the assigned Substrate actor.",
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
        const assigned = yield* workerFor(controller, event.sessionID);
        if (!assigned) {
          if (yield* controller.lead().principal(event.sessionID)) deny();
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
        const lead = yield* controller.lead().principal(event.sessionID);
        if (lead || event.agent === "project-lead") {
          yield* assertActiveLead(controller, event.sessionID, event.agent, {
            lead,
            allowed: leadAllows(event.tool),
            code: "LEAD_FORBIDDEN",
            message: "Project lead tool is outside its management scope",
          });
          return;
        }
        const e = yield* workerFor(controller, event.sessionID);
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
          "Task tools belong to the assigned Substrate actor.",
        );
      }).pipe(
        Effect.mapError((error) => toToolError(error.code, error.message)),
        provide,
      ),
    );
  });
}
