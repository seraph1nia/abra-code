import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { StorageKey, StoragePrefix } from "@abracode/contracts/identities";
import { Records, type Store } from "../../src/storage/store.ts";
import type { Coordination } from "../../src/workflow/coordination.ts";
import type { WorkGraph } from "../../src/work/graph.ts";
import type { ExecutionCheckpoints } from "../../src/work/execution-checkpoints.ts";

/** Record-only tests can inject malformed or lost storage writes without opening a work database. */
export class FixtureRecords extends Records {
  constructor(
    store: Store,
    coordination: Coordination,
    work?: WorkGraph,
    checkpoints?: ExecutionCheckpoints,
  ) {
    const clock = StorageKey.make("fixture/execution-revision");
    let currentStore = () => store;
    super(
      store,
      coordination,
      checkpoints ?? {
        revision: Effect.suspend(() => currentStore().get(clock)).pipe(Effect.map(String)),
        get: (id) => currentStore().get(StorageKey.make(`execution/${id}`)),
        entries: Effect.suspend(() => currentStore().entries(StoragePrefix.make("execution/"))),
        commit: ({ issue_id, execution_id, record, transition }) =>
          Effect.gen(function* () {
            if (work && transition) {
              switch (transition) {
                case "claim":
                  yield* work.claim(issue_id, execution_id);
                  break;
                case "block":
                  yield* work.block(
                    issue_id,
                    execution_id,
                    typeof record.error_or_recovery_reason === "string"
                      ? record.error_or_recovery_reason
                      : "",
                  );
                  break;
                case "resume":
                  yield* work.resume(issue_id, execution_id);
                  break;
                case "close":
                  yield* work.close(issue_id, execution_id);
                  break;
              }
            }
            yield* currentStore().set(clock, randomUUID());
            yield* currentStore().set(StorageKey.make(`execution/${issue_id}`), record);
          }),
      },
    );
    currentStore = () => this.store;
  }
}
