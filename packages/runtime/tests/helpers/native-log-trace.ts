import { Effect, Schema, Stream } from "effect";
import type { OpenCodeClient } from "@opencode/client/effect";
import { Event } from "@opencode/schema/event";
import { EventLog } from "@opencode/schema/event-log";
import type { SessionId } from "@abracode/contracts/identities";

const isWatermark = Schema.is(EventLog.Synced);
const limit = 256;

/** Capture one bounded observation and preserve gaps instead of imputing missing events. */
export function nativeLogTrace(client: OpenCodeClient, sessionID: SessionId, after: number) {
  return client.experimental.session
    .log({ sessionID, after: Event.Seq.make(after), follow: false })
    .pipe(
      Stream.takeUntil(isWatermark),
      Stream.take(limit),
      Stream.runCollect,
      Effect.timeout("10 seconds"),
      Effect.map((chunk) => {
        const entries = Array.from(chunk);
        const watermark = entries.find(isWatermark);
        const events = entries.flatMap((entry) =>
          "durable" in entry && entry.durable?.aggregateID === sessionID
            ? [
                {
                  type: entry.type,
                  seq: entry.durable.seq,
                  ...("inboxID" in entry.data && { message: entry.data.inboxID }),
                },
              ]
            : [],
        );
        const continuous =
          entries.length < limit &&
          watermark?.aggregateID === sessionID &&
          watermark.seq === after + events.length &&
          events.every((event, index) => event.seq === after + index + 1);
        return { after, watermark: watermark?.seq, continuous, events };
      }),
    );
}
