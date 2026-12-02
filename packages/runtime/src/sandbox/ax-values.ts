import { create, toJson, type MessageInitShape } from "@bufbuild/protobuf";
import { Schema } from "effect";
import { ActorUid } from "@abracode/contracts/primitives";
import { AxResource } from "./ax-contract.ts";
import {
  TaskSchema,
  TaskSpecSchema,
  type Task,
} from "./ax-api/generated/pkg/apis/v1alpha1/task_pb.ts";
import {
  WorkspaceSpecSchema,
  type Workspace,
} from "./ax-api/generated/pkg/apis/v1alpha1/workspace_pb.ts";
import {
  GatewaySpecSchema,
  type Gateway,
} from "./ax-api/generated/pkg/apis/v1alpha1/gateway_pb.ts";

/** Protobuf canonical JSON omits scalar defaults and encodes enums by their wire name.
 * Presence of optional messages remains significant. Assigned session IDs are excluded
 * only from launch identity; configuration has its separate immutable receipt. */
export function taskLaunch(spec: MessageInitShape<typeof TaskSpecSchema>) {
  const value = create(TaskSpecSchema, { ...spec, config: undefined, sessionId: "" });
  return toJson(TaskSpecSchema, value);
}

export function sharedValue(value: Workspace | Gateway) {
  const spec =
    value.$typeName === "ax.v1alpha1.Workspace"
      ? value.spec && toJson(WorkspaceSpecSchema, value.spec)
      : value.spec && toJson(GatewaySpecSchema, value.spec);
  return Schema.decodeUnknownSync(AxResource)({ metadata: value.metadata, spec });
}

/** Generated decoding proves structure; these checks establish usable domain identity. */
export function taskValue(value: Task) {
  if (!value.metadata || !value.spec || !value.status)
    throw Error("AX Task is missing metadata, launch or status");
  const uid = Schema.decodeSync(ActorUid)(value.metadata.uid);
  return { ...value, metadata: { ...value.metadata, uid }, spec: value.spec, status: value.status };
}

// Referencing the schema here also keeps the projection coupled to the generated ABI.
export { TaskSchema };
