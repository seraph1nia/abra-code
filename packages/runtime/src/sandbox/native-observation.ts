import { Schema } from "effect";

/** Projections consumed for decisions; native extension fields remain accepted. */
export const NativeWhoami = Schema.Struct({
  status: Schema.Struct({
    userInfo: Schema.Struct({ username: Schema.NonEmptyString, uid: Schema.NonEmptyString }),
  }),
});
const annotations = Schema.Record(Schema.String, Schema.String);
export const NativeDeclaration = Schema.Struct({
  kind: Schema.optionalKey(Schema.String),
  metadata: Schema.Struct({
    name: Schema.NonEmptyString,
    uid: Schema.optionalKey(Schema.String),
    namespace: Schema.optionalKey(Schema.String),
    annotations: Schema.optionalKey(annotations),
    labels: Schema.optionalKey(annotations),
  }),
  spec: Schema.optionalKey(
    Schema.Struct({
      workerImage: Schema.optionalKey(Schema.String),
      replicas: Schema.optionalKey(Schema.Finite),
      ingress: Schema.optionalKey(Schema.Array(Schema.Unknown)),
      template: Schema.optionalKey(
        Schema.Struct({
          metadata: Schema.optionalKey(
            Schema.Struct({ annotations: Schema.optionalKey(annotations) }),
          ),
          spec: Schema.optionalKey(
            Schema.Struct({
              containers: Schema.optionalKey(Schema.Array(Schema.Struct({ image: Schema.String }))),
            }),
          ),
        }),
      ),
    }),
  ),
  status: Schema.optionalKey(
    Schema.Struct({ availableReplicas: Schema.optionalKey(Schema.Finite) }),
  ),
});
export function decodeNativeDeclaration(value: unknown) {
  if (!Schema.is(NativeDeclaration)(value)) throw Error("Invalid native declaration");
  return value;
}
