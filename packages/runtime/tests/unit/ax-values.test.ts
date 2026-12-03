import { create, fromJson } from "@bufbuild/protobuf";
import { expect, test } from "vite-plus/test";
import { taskLaunch, taskValue, sharedValue } from "@abracode/ax/values";
import {
  TaskSchema,
  TaskSpecSchema,
  TaskState,
} from "@abracode/ax/protocol/pkg/apis/v1alpha1/task_pb";
import { WorkspaceSchema } from "@abracode/ax/protocol/pkg/apis/v1alpha1/workspace_pb";
import {
  GatewaySchema,
  GatewayRefSchema,
} from "@abracode/ax/protocol/pkg/apis/v1alpha1/gateway_pb";
import { sha256Json } from "../../src/digest.ts";
import { buildAxLaunch } from "../../src/sandbox/ax-launch.ts";
import { AxProfileUid } from "@abracode/contracts/identities";

const uid = "00000000-0000-4000-8000-000000000001";
test("generated values canonicalize scalar defaults and exclude AX-assigned session IDs", () => {
  const original = create(TaskSpecSchema, { workspace: { name: "shared" }, commands: ["run"] });
  const observed = fromJson(TaskSpecSchema, {
    workspace: { name: "shared", path: "" },
    commands: ["run"],
    debug: false,
    env: [],
    sessionId: "assigned-by-ax",
    config: { abra: { launch: "receipt" } },
  });
  expect(taskLaunch(original)).toEqual(taskLaunch(observed));
  expect(sha256Json(taskLaunch(original))).toBe(sha256Json(taskLaunch(observed)));
  expect(taskLaunch({ ...observed, commands: ["changed"] })).not.toEqual(taskLaunch(original));
  expect(
    taskLaunch({ ...observed, gateway: create(GatewayRefSchema, { name: "changed" }) }),
  ).not.toEqual(taskLaunch(original));
});

test("protocol enum names and numbers decode consistently while domain identity stays required", () => {
  const base = {
    metadata: { uid, name: "task", atespace: "abra" },
    spec: {},
    status: { state: "TASK_STATE_SUSPENDED" },
  };
  const named = taskValue(fromJson(TaskSchema, base));
  const numbered = taskValue(fromJson(TaskSchema, { ...base, status: { state: 4 } }));
  expect(named.status.state).toBe(TaskState.SUSPENDED);
  expect(numbered).toEqual(named);
  expect(() => taskValue(create(TaskSchema))).toThrow(/missing/);
  expect(() =>
    taskValue(fromJson(TaskSchema, { ...base, metadata: { uid: "foreign-invalid" } })),
  ).toThrow();
});

test("shared projections omit scalar defaults but retain meaningful optional-message presence", () => {
  const metadata = { uid, name: "shared", atespace: "abra" };
  expect(sharedValue(create(GatewaySchema, { metadata, spec: {} }))).toEqual(
    sharedValue(fromJson(GatewaySchema, { metadata, spec: { egress: [] } })),
  );
  const absent = sharedValue(create(WorkspaceSchema, { metadata, spec: {} }));
  const present = sharedValue(create(WorkspaceSchema, { metadata, spec: { profile: {} } }));
  expect(absent.spec).not.toEqual(present.spec);
});

test("qualification and production launch semantics share one builder with separate operation authority", () => {
  const workspace = sharedValue(
    create(WorkspaceSchema, { metadata: { uid, name: "shared", atespace: "abra" }, spec: {} }),
  );
  const gateway = sharedValue(
    create(GatewaySchema, { metadata: { uid, name: "writer", atespace: "abra" }, spec: {} }),
  );
  const input = {
    workload: "writer" as const,
    configuration: {},
    workspace,
    gateway,
    profile_uid: AxProfileUid.make(uid),
    providers: { public: { settings: { apiKey: "ax-placeholder" } } },
  };
  const production = buildAxLaunch({ ...input, operation: "managed-operation" });
  const probe = buildAxLaunch({ ...input, operation: "qualification-probe" });
  expect(taskLaunch(production)).toEqual(taskLaunch(probe));
  expect(production.config).not.toEqual(probe.config);
  const command = buildAxLaunch({
    ...input,
    workload: "commands",
    gateway: undefined,
    operation: "command-probe",
  });
  expect(command.gateway).toBeUndefined();
  expect(
    JSON.parse(command.env.find((entry) => entry.name === "ABRA_CONFIG")!.value).providers,
  ).toEqual({});
});
