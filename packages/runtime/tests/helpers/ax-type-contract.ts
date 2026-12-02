import type { AxClient } from "../../src/sandbox/ax-api.ts";

/** Checked by the required package typecheck; never executed as an RPC. */
export function rejectInvalidAxCalls(api: AxClient) {
  // @ts-expect-error The generated service has no arbitrary method dispatch.
  api.unknownMethod({});
  // @ts-expect-error Misspelled request fields must fail compilation.
  void api.getTask({ atespace: "abra", naem: "task" });
  // @ts-expect-error Request values retain the upstream protocol type.
  void api.listTasks({ pageSize: "many" });
}
