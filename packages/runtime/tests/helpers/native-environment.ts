import { Schema } from "effect";
import { CodingEnvironment } from "../../src/config/contracts.ts";

/** Both native backends run the same fixtures with a captured, non-secret declaration. */
export function nativeEnvironment(): typeof CodingEnvironment.Type {
  if (process.env.ABRA_CODING_ENVIRONMENT)
    return Schema.decodeUnknownSync(CodingEnvironment)(
      JSON.parse(process.env.ABRA_CODING_ENVIRONMENT),
    );
  return Schema.decodeUnknownSync(CodingEnvironment)({
    mode: "substrate",
    state_directory: process.env.ABRA_SANDBOX_STATE,
    template: process.env.ABRA_WORKER_TEMPLATE,
    api_port: Number(process.env.ABRA_API_PORT ?? 18443),
    router_port: Number(process.env.ABRA_ROUTER_PORT ?? 18444),
  });
}
