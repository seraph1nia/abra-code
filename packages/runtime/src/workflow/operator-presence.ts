import { Effect, Schema } from "effect";
import {
  Presence,
  type PresenceChange,
  type PresenceResult,
} from "@abracode/contracts/web/operator-presence";
import { StorageKey, timestamp } from "@abracode/contracts/identities";
import { CrewError } from "../domain.ts";
import { decode } from "../decode.ts";
import type { Records } from "../storage/store.ts";
import { committedScope } from "../invalidations.ts";

const Entry = Schema.Struct({ ...Presence.fields, request_id: Schema.String });
const currentKey = StorageKey.make("operator-presence/current");
const pastKey = (revision: number) => StorageKey.make("operator-presence/revision-" + revision);
const stateOf = ({ revision, interval }: typeof Presence.Type): typeof Presence.Type =>
  interval ? { revision, interval } : { revision };

/** The head is the commit point. Saving its previous value first makes restart and replay safe. */
export class OperatorPresence {
  constructor(private readonly records: Records) {}
  private read(key: StorageKey) {
    return this.records.store
      .get(key)
      .pipe(Effect.flatMap((raw) => decode(Schema.UndefinedOr(Entry), raw, "Operator presence")));
  }
  get current() {
    return this.read(currentKey).pipe(
      Effect.map((head) => (head ? stateOf(head) : { revision: 0 })),
    );
  }
  interval = Effect.fn("OperatorPresence.interval")({ self: this }, function* (id: number) {
    const current = yield* this.read(currentKey);
    const entry = current?.interval?.id === id ? current : yield* this.read(pastKey(id + 1));
    if (entry?.interval?.id !== id || !entry.interval.ended_at)
      return yield* new CrewError("PRESENCE_INTERVAL", "This completed absence is unavailable.");
    return { ...entry.interval, ended_at: entry.interval.ended_at };
  });
  change(input: typeof PresenceChange.Type) {
    return this.records.coordinateCommit(() =>
      Effect.gen({ self: this }, function* (): Effect.fn.Return<
        typeof PresenceResult.Type,
        CrewError
      > {
        const current = yield* this.read(currentKey);
        const state = current ? stateOf(current) : { revision: 0 };
        if (state.revision !== input.expected_revision) {
          const revision = input.expected_revision + 1;
          const previous =
            current?.revision === revision
              ? current
              : revision < state.revision
                ? yield* this.read(pastKey(revision))
                : undefined;
          if (
            previous?.request_id === input.request_id &&
            previous.interval &&
            (input.action === "return") === Boolean(previous.interval.ended_at)
          )
            return { state, result: "replayed", original: stateOf(previous) };
          return { state, result: "stale" };
        }
        const open = current?.interval && !current.interval.ended_at ? current.interval : undefined;
        if ((input.action === "return") !== Boolean(open)) return { state, result: "stale" };
        const revision = state.revision + 1;
        const at = yield* timestamp;
        if (open && at < open.started_at)
          return yield* new CrewError(
            "PRESENCE_CLOCK",
            "The clock precedes the absence. Check the controller clock and retry.",
          );
        const next = {
          revision,
          interval: open ? { ...open, ended_at: at } : { id: revision, started_at: at },
        };
        if (current) yield* this.records.store.set(pastKey(current.revision), current);
        yield* this.records.store.set(currentKey, { ...next, request_id: input.request_id });
        yield* committedScope({ attention: true });
        return { state: next, result: "applied" };
      }),
    );
  }
}
