import { Schema } from "effect";
import { AxResourceUid } from "@abracode/contracts/identities";
export const AxShared = Schema.Struct({
  name: Schema.String,
  uid: AxResourceUid,
  spec_hash: Schema.String,
});
export const AxResource = Schema.Struct({
  metadata: Schema.Struct({ name: Schema.String, uid: AxResourceUid, atespace: Schema.String }),
  spec: Schema.Record(Schema.String, Schema.Json),
});
export const captureAx = (r: typeof AxResource.Type, hash: (v: unknown) => string) => ({
  name: r.metadata.name,
  uid: r.metadata.uid,
  spec_hash: hash(r.spec),
});
