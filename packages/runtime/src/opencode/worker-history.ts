import { Effect } from "effect";
import type { OpenCodeClient } from "@opencode/client/effect";
import type { SessionMessage } from "@opencode/schema/session-message";
import { timestamp, StorageKey, type SessionId } from "@abracode/contracts/identities";
import {
  workerHistoryMessage,
  type WorkerHistoryQuery,
} from "@abracode/contracts/web/worker-history";
import { projectNativeMessage } from "../opencode/agui/messages.ts";
import { stripUndefined } from "../json-wire.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import { toolPresentation } from "../presentation/tool-presentation.ts";

export const projectMessage = (message: SessionMessage.Info) =>
  projectNativeMessage(message, toolPresentation);

export const transcriptKey = (session: SessionId) =>
  StorageKey.make("sandbox/transcripts/" + session);

export const workerHistoryPage = Effect.fn("Web.workerHistoryPage")(function* (
  client: OpenCodeClient,
  { session_id, cursor }: Pick<typeof WorkerHistoryQuery.Type, "session_id" | "cursor">,
) {
  const page = yield* nativeDomain(client.message).list({
    sessionID: session_id,
    limit: 8,
    ...(cursor ? { cursor } : { order: "desc" as const }),
  });
  return stripUndefined({
    session_id,
    source: undefined,
    archive_complete: undefined,
    observed_at: yield* timestamp,
    older: page.cursor.next,
    messages: [...page.data].reverse().flatMap((message) => {
      const projected = projectMessage(message);
      return projected ? [workerHistoryMessage(projected)] : [];
    }),
  });
});
