import { Schema } from "effect";

const decodeURL = Schema.decodeResult(Schema.URLFromString);
export const HttpsOrigin = Schema.String.check(
  Schema.makeFilter((value) => {
    const result = decodeURL(value);
    if (result._tag === "Failure") return "Expected a private HTTPS endpoint";
    const url = result.success;
    return (
      (url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        url.pathname === "/" &&
        !url.search &&
        !url.hash) ||
      "Expected an HTTPS origin without credentials or a path"
    );
  }),
);
export const ClusterEndpoint = Schema.Struct({
  url: HttpsOrigin,
  servername: Schema.NonEmptyString,
});
export const ClusterEndpoints = Schema.Struct({
  version: Schema.Literal(1),
  ax: ClusterEndpoint,
  api: ClusterEndpoint,
  router: ClusterEndpoint,
});
