import { basename, dirname, join, resolve } from "node:path";
import { Effect } from "effect";
import { AbsolutePath, LockKey } from "@abracode/contracts/identities";
import { sha256 } from "../digest.ts";
import type { Config } from "../domain.ts";
import { realpath } from "../filesystem.ts";
import { FileLocks } from "../storage/lock.ts";

export const acquireControllerCustody = (config: Pick<Config, "work_database">, locks: FileLocks) =>
  Effect.gen(function* () {
    // Older central controllers retain this same lifetime lock.
    yield* locks.acquire(LockKey.make("scheduler-leader"));
    const database = yield* realpath(config.work_database).pipe(
      Effect.catchIf(
        (error) => error.code === "ENOENT",
        () =>
          realpath(dirname(config.work_database)).pipe(
            Effect.catchIf(
              (error) => error.code === "ENOENT",
              () => Effect.succeed(dirname(config.work_database)),
            ),
            Effect.map((parent) => resolve(parent, basename(config.work_database))),
          ),
      ),
    );
    const databaseLocks = new FileLocks(
      AbsolutePath.make(join(dirname(database), ".abracode-locks")),
    );
    yield* databaseLocks.acquire(LockKey.make(`work-${sha256(database).slice(0, 40)}`));
  });
