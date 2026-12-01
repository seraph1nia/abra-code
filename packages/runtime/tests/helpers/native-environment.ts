import { Schema } from "effect";
import { CodingEnvironment } from "../../src/config/contracts.ts";

/** Native fixtures require a qualified AX declaration; no execution fallback. */
export function nativeEnvironment(): typeof CodingEnvironment.Type {
  if (!process.env.ABRA_CODING_ENVIRONMENT) throw Error("Qualified AX configuration is required");
  return Schema.decodeUnknownSync(CodingEnvironment)(
    JSON.parse(process.env.ABRA_CODING_ENVIRONMENT),
  );
}
