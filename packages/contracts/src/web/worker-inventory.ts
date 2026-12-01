import { Schema } from "effect";

const WorkerPod = Schema.Struct({
  name: Schema.String,
  pool: Schema.String,
  status: Schema.String,
});
const Actor = Schema.Struct({
  name: Schema.String,
  uid: Schema.String,
  status: Schema.String,
  worker: Schema.optional(Schema.String),
  issue: Schema.optional(Schema.String),
  purpose: Schema.optional(Schema.Literals(["Issue workspace", "Review", "Verification"])),
});
export const WorkerInventorySchema = Schema.Struct({
  observed_at: Schema.String,
  assignments: Schema.Array(
    Schema.Struct({
      issue: Schema.String,
      repository: Schema.String,
      role: Schema.String,
      status: Schema.String,
      runtime: Schema.Literals(["Local", "Substrate", "AX"]),
      session: Schema.optional(Schema.String),
    }),
  ),
  environments: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      repositories: Schema.Array(Schema.String),
      workers: Schema.NullOr(Schema.Array(WorkerPod)),
      actors: Schema.NullOr(Schema.Array(Actor)),
    }),
  ),
});
export type WorkerInventory = typeof WorkerInventorySchema.Type;
