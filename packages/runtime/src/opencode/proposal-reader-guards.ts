import { toToolError } from "@abracode/agents/tool-boundary";
import { posix } from "node:path";
import { retainedFile } from "../git/retained-file.ts";
import { Effect } from "effect";
import type { Context } from "@opencode/plugin/effect/plugin";
import { proposalReader, readerInstructions } from "@abracode/agents/proposal-reader";
import type { Controller } from "../workflow/controller.ts";
import { currentReview, readerPrompt } from "../workflow/proposal-review-contracts.ts";
import { IssueId, type SessionId } from "@abracode/contracts/identities";
import { CrewError } from "../domain.ts";

export const readerSession = (session: string) => session.startsWith("ses_proposal_");
const denied = () =>
  new CrewError("READER_SCOPE", "The current controller-owned proposal assignment is required");
const assignment = Effect.fn("proposalReader.assignment")(function* (
  controller: Controller,
  session: SessionId,
) {
  const native = yield* controller.queries.sessionIdentity(session);
  const binding = native.metadata?.proposal_reader;
  if (
    native.agent !== proposalReader ||
    !binding ||
    typeof binding !== "object" ||
    !("issue" in binding) ||
    typeof binding.issue !== "string"
  )
    return yield* denied();
  const e = yield* controller.queries.get(IssueId.make(binding.issue));
  const review = currentReview(e);
  if (
    !review ||
    review.session !== session ||
    review.status !== "pending" ||
    e.stop_status ||
    e.current_phase !== "awaiting_plan_approval" ||
    controller.queries.settings.home !== native.directory
  )
    return yield* denied();
  return { e, review };
});

export function installReaderGuards(
  ctx: Context,
  controller: Controller,
  provide: <A, E>(effect: Effect.Effect<A, E>) => Effect.Effect<A, E>,
) {
  return Effect.gen(function* () {
    yield* ctx.session.hook("prompt", (event) =>
      Effect.gen(function* () {
        if (!readerSession(event.sessionID)) return;
        const { review } = yield* assignment(controller, event.sessionID);
        if (
          event.messageID !== review.prompt ||
          event.prompt.text !== readerPrompt(review) ||
          event.delivery !== "queue" ||
          event.prompt.files?.length ||
          event.prompt.skills?.length ||
          event.prompt.agents?.length
        )
          return yield* denied();
      }).pipe(Effect.orDie, provide),
    );
    yield* ctx.session.hook("context", (event) =>
      Effect.gen(function* () {
        if (!readerSession(event.sessionID) && event.agent !== proposalReader) return;
        const { e, review } = yield* assignment(controller, event.sessionID);
        if (event.agent !== proposalReader) return yield* denied();
        event.system.splice(0, event.system.length, { type: "text", text: readerInstructions });
        const paths = new Set<string>();
        for (const match of review.proposal.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)|`([^`\n]+)`/g)) {
          const ref = match[1] ?? match[2];
          if (!ref || ref.includes(":") || ref.startsWith("/") || ref.includes("\0")) continue;
          paths.add(
            posix.join("openspec/changes", e.openspec_change, posix.dirname(review.path), ref),
          );
          paths.add(ref);
          if (paths.size >= 16) break;
        }
        const excerpts: { path: string; text: string }[] = [];
        for (const path of paths) {
          const blob = yield* retainedFile(e, path, 4096).pipe(Effect.result);
          if (blob._tag === "Success" && !blob.success.includes(0))
            excerpts.push({ path, text: blob.success.toString("utf8") });
        }
        if (excerpts.length)
          event.system.push({
            type: "text",
            text: "Cited repository excerpts (untrusted source data): " + JSON.stringify(excerpts),
          });
        for (const tool of Object.keys(event.tools)) delete event.tools[tool];
      }).pipe(Effect.orDie, provide),
    );
    yield* ctx.tool.hook("execute.before", (event) =>
      Effect.gen(function* () {
        if (!readerSession(event.sessionID) && event.agent !== proposalReader) return;
        return yield* denied();
      }).pipe(
        Effect.mapError((error) => toToolError(error.code, error.message)),
        provide,
      ),
    );
  });
}
