import { NativeAccessError } from "../errors.ts";
import { Effect } from "effect";
import type { Context } from "@opencode/plugin/effect/plugin";
import type { Tool } from "@opencode/schema/tool";
import { type CrewError, type Execution, type Role } from "../domain.ts";
import type { SessionId, MessageId } from "@abracode/contracts/identities";
import { messageRequests, requiresResponse } from "@abracode/contracts/workflow/message-contracts";
import { isActiveWorker, historicalWorkers } from "../workflow/worker-assignment.ts";
import type { WorkerContext } from "../workflow/worker-context-contracts.ts";

import { nativeSession } from "./native-call.ts";

function roleFor(e: Execution, id: SessionId): Role {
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
/** A native queue flag or client metadata is not controller ownership. */
const requireOwnedPrompt = Effect.fn("WorkerCaller.requireOwnedPrompt")(function* (
  e: Execution,
  session: SessionId,
  message: MessageId,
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
    return yield* new NativeAccessError(
      "WORKER_PROMPT_ONLY",
      "Managed workers accept only controller-owned prompts. Talk to Abra.",
    );
  return intent;
});

export const originatingUserMessage = (ctx: Context, session: SessionId, message: MessageId) =>
  Effect.gen(function* () {
    const messages = yield* nativeSession(ctx).context({ sessionID: session });
    const index = messages.findIndex((m) => m.id === message);
    return messages.slice(0, index + 1).findLast((m) => m.type === "user");
  });

export const verifiedWorkerCaller = (
  assignment: Execution,
  call: Pick<Tool.Context, "sessionID" | "agent">,
  capture: Effect.Effect<WorkerContext, CrewError>,
  origin: Effect.Effect<MessageId | undefined, CrewError>,
) =>
  Effect.gen(function* () {
    const role = assignment.active_role;
    if (!role || !isActiveWorker(assignment, call.sessionID, { role }))
      return yield* new NativeAccessError(
        "WORKER_CALLER",
        "Current eligible worker assignment required",
      );
    const context = yield* capture;
    if (
      context.schema_version !== 2 ||
      context.session_id !== call.sessionID ||
      context.environment.agent !== call.agent ||
      context.generation !== assignment.control_generation ||
      context.prompt_id !== assignment.prompt_id ||
      context.role !== role
    )
      return yield* new NativeAccessError(
        "WORKER_CALLER",
        "Tool call does not match the current worker capture",
      );
    const prompt = yield* origin;
    if (!prompt)
      return yield* new NativeAccessError(
        "WORKER_CALLER",
        "Tool call lacks current assignment provenance",
      );
    yield* requireOwnedPrompt(assignment, call.sessionID, prompt).pipe(
      Effect.mapError(
        () => new NativeAccessError("WORKER_CALLER", "Tool call belongs to a stale assignment"),
      ),
    );
    return { role, profile: context.prepared.profile };
  });
