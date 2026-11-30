import { Effect, Schema } from "effect";
import { ExecutionRecordSchema } from "../../src/storage/contracts.ts";
import { sandboxServices } from "../../src/sandbox/services.ts";
import { retainedExecution } from "./retained-execution.ts";

// A disposable process holding the production preview owner over retained records.
process.once("message", (message) => {
  void (async () => {
    const execution = Schema.decodeUnknownSync(ExecutionRecordSchema)(message);
    if (execution.setup) throw new Error("Expected an issue writer");
    const f = await retainedExecution(execution);
    const workers = sandboxServices(f.records);
    process.once("SIGTERM", () => {
      void Effect.runPromise(workers.close).finally(() => process.exit());
    });
    process.send?.(await Effect.runPromise(workers.observation.preview(execution.issue_id)));
  })().catch((error: unknown) => {
    process.send?.({ error: String(error) });
    process.exitCode = 1;
    process.disconnect?.();
  });
});
