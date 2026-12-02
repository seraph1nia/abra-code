import { fileURLToPath } from "node:url";
import { inProcessScope } from "./process-scope.ts";
process.exitCode = await inProcessScope(process.execPath, [
  "--import",
  "tsx",
  fileURLToPath(new URL("./acceptance-main.ts", import.meta.url)),
  ...process.argv.slice(2),
]);
