import { writeSync } from "node:fs";
import { Effect } from "effect";
import { AbsolutePath, IssueId } from "@abracode/contracts/identities";
import { SqliteWorkGraph } from "../../src/work/graph.ts";
import type { CheckpointWrite } from "../../src/work/execution-checkpoints.ts";

const [, , path, mode, input] = process.argv;
const write = JSON.parse(input!) as CheckpointWrite;
const park = () => {
  writeSync(1, "boundary\n");
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
  return null;
};

await Effect.runPromise(
  Effect.scoped(
    Effect.gen(function* () {
      const graph = yield* SqliteWorkGraph.open(AbsolutePath.make(path!));
      if (mode === "read") {
        const id = IssueId.make(write.issue_id);
        console.log(
          JSON.stringify({
            issue: yield* graph.show(id),
            checkpoint: yield* graph.checkpoints.get(id),
            history: yield* graph.history(id),
          }),
        );
        return;
      }
      if (mode === "before") {
        // This fires after the status and history writes, while their transaction is open.
        const db = graph["db"];
        db.function("park_at_commit", park);
        db.exec(`CREATE TEMP TRIGGER checkpoint_interruption BEFORE UPDATE ON execution_checkpoints
                 BEGIN SELECT park_at_commit(); END`);
      }
      const result = yield* Effect.result(graph.checkpoints.commit(write));
      if (mode === "after" && result._tag === "Success") park();
      else console.log(result._tag === "Success" ? "committed" : result.failure.code);
    }),
  ),
);
