import { create } from "@bufbuild/protobuf";
import { Schema } from "effect";
import { AxProfileUid, AxResourceUid } from "@abracode/contracts/identities";
import { sha256Json } from "../digest.ts";
import { axRelease, AxResource, AxShared, captureAx } from "./ax-contract.ts";
import { nativeProtocolMarker, type WorkerConfiguration } from "./task.ts";
import { TaskSpecSchema } from "@abracode/ax/protocol/pkg/apis/v1alpha1/task_pb";
import { taskLaunch } from "@abracode/ax/values";

export const AxWorkload = Schema.Literals(["writer", "commands"]);
export type AxWorkload = typeof AxWorkload.Type;
export const AxIntent = Schema.Struct({
  version: Schema.Literal(axRelease.intent_version),
  revision: Schema.Literal(axRelease.ax_revision),
  operation: Schema.String,
  configuration: Schema.String,
  workload: AxWorkload,
  launch: Schema.String,
  profile_uid: AxProfileUid,
  workspace: AxShared,
  gateway: Schema.optional(AxShared),
});

/** Shared by operator probes and managed creation; authority/Task names stay with callers. */
export function buildAxLaunch(input: {
  workload: AxWorkload;
  configuration: WorkerConfiguration;
  operation: string;
  workspace: typeof AxResource.Type;
  gateway?: typeof AxResource.Type;
  profile_uid: AxProfileUid;
  providers: Readonly<Record<string, Schema.Json>>;
}) {
  const { workload, configuration, operation, workspace, gateway, profile_uid, providers } = input;
  const spec = create(TaskSpecSchema, {
    workspace: { name: workspace.metadata.name },
    ...(gateway && { gateway: { name: gateway.metadata.name } }),
    commands: [
      "/bin/sh",
      "-ec",
      'umask 077; printf %s "$ABRA_CONFIG" > /tmp/abra-worker.json; exec opencode serve --hostname 0.0.0.0 --port 4096',
    ],
    env: [
      { name: "HOME", value: "/home/node" },
      { name: "OPENCODE_CONFIG", value: "/tmp/abra-worker.json" },
      { name: "OPENCODE_SERVER_PASSWORD", value: nativeProtocolMarker },
      {
        name: "ABRA_CONFIG",
        value: JSON.stringify({
          ...configuration,
          plugins: ["/opt/abra/plugin"],
          providers: workload === "commands" ? {} : providers,
        }),
      },
    ],
  });
  spec.config = {
    abra: {
      version: axRelease.intent_version,
      revision: axRelease.ax_revision,
      operation,
      configuration: sha256Json(configuration),
      workload,
      launch: sha256Json(taskLaunch(spec)),
      profile_uid,
      workspace: captureAx(workspace, sha256Json),
      ...(gateway && { gateway: captureAx(gateway, sha256Json) }),
    },
  };
  return spec;
}

/** Fingerprint the generated projection and both launch modes with fixed public inputs. */
export const axLaunchContract = sha256Json({
  descriptor: axRelease.descriptor_sha256,
  launches: (["writer", "commands"] as const).map((workload) =>
    taskLaunch(
      buildAxLaunch({
        workload,
        configuration: { agent: { contract: { description: "Launch contract", mode: "primary" } } },
        operation: "contract",
        profile_uid: AxProfileUid.make("00000000-0000-4000-8000-000000000001"),
        workspace: {
          metadata: {
            name: "workspace",
            uid: AxResourceUid.make("00000000-0000-4000-8000-000000000002"),
            atespace: "contract",
          },
          spec: {},
        },
        gateway: {
          metadata: {
            name: "gateway",
            uid: AxResourceUid.make("00000000-0000-4000-8000-000000000003"),
            atespace: "contract",
          },
          spec: {},
        },
        providers: {
          contract: { settings: { baseURL: "https://provider.test/v1", apiKey: "ax-placeholder" } },
        },
      }),
    ),
  ),
});
