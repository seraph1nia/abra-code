import { fileURLToPath } from "node:url";
import { inProcessScope } from "./process-scope.ts";
process.exitCode = await inProcessScope(
  process.execPath,
  [
    "--import",
    "tsx",
    fileURLToPath(
      new URL("../../packages/runtime/tests/evaluation/mission-pilot-main.ts", import.meta.url),
    ),
    ...process.argv.slice(2),
  ],
  { reap: true },
);
