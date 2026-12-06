import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test, type TestContext } from "vite-plus/test";
import { create, fromJson, toJson } from "@bufbuild/protobuf";
import { AX } from "@abracode/ax/protocol/pkg/apis/v1alpha1/ax_pb";
import { TaskSchema } from "@abracode/ax/protocol/pkg/apis/v1alpha1/task_pb";
import { WorkspaceSchema } from "@abracode/ax/protocol/pkg/apis/v1alpha1/workspace_pb";
import { GatewaySchema } from "@abracode/ax/protocol/pkg/apis/v1alpha1/gateway_pb";
import { sharedValue } from "@abracode/ax/values";
import { createClient, createRouterTransport } from "@connectrpc/connect";
import { Code, ConnectError } from "@connectrpc/connect";
import { AbsolutePath, AxProfileUid } from "@abracode/contracts/identities";
import { Ax } from "../../src/sandbox/ax.ts";
import { SandboxAccess } from "../../src/sandbox/access.ts";
import { nativeProtocolMarker } from "../../src/sandbox/task.ts";
import { sha256Json } from "../../src/digest.ts";
import { axFixtureEnvironment } from "../helpers/ax-fixture.ts";

import { axRelease, captureAx } from "../../src/sandbox/ax-contract.ts";
import { axLaunchContract } from "../../src/sandbox/ax-launch.ts";

const uid = (n: number) => "00000000-0000-4000-8000-" + n.toString().padStart(12, "0");
async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "abra-ax-api-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const environment: {
    -readonly [K in keyof typeof axFixtureEnvironment]: (typeof axFixtureEnvironment)[K];
  } & { verification_gateway?: string } = {
    ...axFixtureEnvironment,
    state_directory: AbsolutePath.make(root),
  };
  const workspace = {
    metadata: { name: environment.workspace, uid: uid(5), atespace: "abra" },
    spec: { profile: { ateTemplate: { name: "shared" } }, setup: { commands: ["git init -q"] } },
  };
  const gateway = {
    metadata: { name: environment.gateway, uid: uid(6), atespace: "abra" },
    spec: { egress: [] },
  };
  const inputs = {
    endpoints: undefined as string | undefined,
    principal: "controller@" + uid(10),
    declarations: Array.from({ length: 7 }, (_, i) => ({
      key: i === 0 ? "profile" : "policy-" + i,
      uid: i === 0 ? uid(2) : uid(10 + i),
      hash: "captured",
    })),
  };
  const qualification = {
    version: axRelease.qualification_version,
    ax_revision: axRelease.ax_revision,
    substrate_revision: axRelease.substrate_revision,
    installation_uid: environment.installation_uid,
    atespace: "abra",
    workspace: captureAx(sharedValue(fromJson(WorkspaceSchema, workspace)), sha256Json),
    gateway: captureAx(sharedValue(fromJson(GatewaySchema, gateway)), sha256Json),
    verification_gateway: null,
    inputs,
    profile_uid: uid(2),
    profile: "memory",
    launch_contract: axLaunchContract,
    providers: {
      fixture: {
        settings: { baseURL: "https://provider.test/v1", apiKey: "ax-placeholder" },
        models: {},
      },
    },
    workloads: { writer: true, commands: true },
  };
  await mkdir(join(root, "ax/native"), { recursive: true });
  const qualify = (change = {}) =>
    writeFile(
      join(root, "ax/native", uid(5) + ".json"),
      JSON.stringify({ ...qualification, ...change }),
    );
  await qualify();
  const state = {
    task: undefined as any,
    actor: false,
    creates: 0,
    mutations: 0,
    failedReads: 0,
    failedReadCode: Code.Unavailable,
    lostCreate: false,
    lostDelete: false,
    lostResume: false,
    orphan: false,
    error: undefined as Code | undefined,
    workspace,
    gateway,
    inputs: structuredClone(inputs),
    calls: [] as string[],
  };
  const access = new SandboxAccess();
  access.axReady = async () => {};
  access.actorExists = async () => state.actor;
  access.qualificationInputs = async () => state.inputs;
  t.onTestFinished(() => access.close());
  const before = (method: string) => {
    state.calls.push(method);
    if (method === "GetTask" && state.failedReads-- > 0)
      throw new ConnectError("dying forward", state.failedReadCode);
    if (state.error) throw new ConnectError("fixture-private-detail", state.error);
  };
  const observed = () => {
    if (!state.task) throw new ConnectError("absent", Code.NotFound);
    return fromJson(TaskSchema, state.task);
  };
  const transport = createRouterTransport((router) =>
    router.service(AX, {
      getWorkspace() {
        before("GetWorkspace");
        return fromJson(WorkspaceSchema, state.workspace);
      },
      getGateway() {
        before("GetGateway");
        return fromJson(GatewaySchema, state.gateway);
      },
      listTasks() {
        before("ListTasks");
        return { tasks: state.task ? [observed()] : [] };
      },
      getTask() {
        before("GetTask");
        return observed();
      },
      createTask(input) {
        before("CreateTask");
        if (state.task) throw new ConnectError("exists", Code.AlreadyExists);
        state.creates++;
        state.actor = true;
        if (state.orphan) throw new ConnectError("lost", Code.Unavailable);
        const task = create(TaskSchema, input.task);
        if (!task.metadata) throw Error("Missing Task metadata");
        task.metadata.uid = uid(3);
        state.task = toJson(TaskSchema, task);
        state.task.status = {
          actor: input.task?.metadata?.name,
          actorUid: uid(4),
          state: "TASK_STATE_SUSPENDED",
          conditions: [{ type: "Ready", status: "True" }],
        };
        if (state.lostCreate) throw new ConnectError("lost", Code.Unavailable);
        return observed();
      },
      resumeTask() {
        before("ResumeTask");
        observed();
        state.mutations++;
        state.task.status.state = "TASK_STATE_RUNNING";
        if (state.lostResume) throw new ConnectError("lost reply", Code.Aborted);
        return observed();
      },
      suspendTask() {
        before("SuspendTask");
        observed();
        state.mutations++;
        state.task.status.state = "TASK_STATE_SUSPENDED";
        return observed();
      },
      deleteTask() {
        before("DeleteTask");
        observed();
        state.mutations++;
        state.task = undefined;
        state.actor = false;
        if (state.lostDelete) throw new ConnectError("lost", Code.Unavailable);
        return {};
      },
    }),
  );
  const client = () => new Ax(environment, access, createClient(AX, transport));
  return { root, environment, client, state, qualify, access };
}

test("AX creation recovery observes the original intent and never allocates a missing Task", async (t) => {
  const f = await fixture(t),
    client = f.client();
  const identity = { kind: "campaign-check", operation: "recover-original" };
  await assert.rejects(client.observeProvision(identity, {}, "commands"), { code: "AX_NOT_FOUND" });
  assert.equal(f.state.creates, 0);
  const original = await client.provision(identity, {}, "commands");
  assert.deepEqual(await client.observeProvision(identity, {}, "commands"), original);
  await assert.rejects(
    client.observeProvision({ ...identity, operation: "foreign" }, {}, "commands"),
  );
  assert.equal(f.state.creates, 1);
});

test("public AX lifecycle budgets include stalled nested readiness without late mutation", async (t) => {
  const f = await fixture(t);
  const client = f.client();
  const actor = await client.provision({ issue: "budget" }, {});
  for (const ending of ["expiry", "cancellation"]) {
    for (const method of ["resume", "suspend", "retire"] as const) {
      let release!: () => void;
      let start!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const started = new Promise<void>((resolve) => {
        start = resolve;
      });
      f.access.axReady = () => {
        start();
        return gate;
      };
      const owner = new AbortController();
      const mutations = f.state.mutations;
      const pending = client[method](actor, {
        timeout: ending === "expiry" ? 25 : 1000,
        signal: owner.signal,
      });
      await started;
      if (ending === "cancellation") owner.abort();
      await assert.rejects(pending);
      release();
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(f.state.mutations, mutations);
    }
  }
  f.access.axReady = async () => {};
  await client.resume(actor);
  assert.equal(f.state.mutations, 1);
});

test("resume readiness polling expires within its original action without replaying the mutation", async (t) => {
  const f = await fixture(t);
  const client = f.client();
  const actor = await client.provision({ issue: "readiness-budget" }, {});
  f.state.task.status.conditions = [];
  f.state.calls.length = 0;
  await assert.rejects(client.resume(actor, { timeout: 75 }), { code: "AX_OPERATION_UNCERTAIN" });
  assert.equal(f.state.mutations, 1);
  assert.equal(f.state.calls.filter((call) => call === "GetTask").length, 3);
  assert.equal(f.state.calls.filter((call) => call === "ResumeTask").length, 1);
});

test("AX Tasks inherit one Workspace and contain placeholders with no private template or platform credentials", async (t) => {
  const f = await fixture(t);
  const actor = await f.client().provision({ issue: "credentials" }, {});
  assert.equal(actor.profile_uid, uid(2));
  assert.equal(f.state.task.spec.profile, undefined);
  assert.deepEqual(f.state.task.spec.workspace, { name: "workspace-v1" });
  const env = f.state.task.spec.env;
  assert.equal(
    env.find((e: any) => e.name === "OPENCODE_SERVER_PASSWORD").value,
    nativeProtocolMarker,
  );
  assert.equal(
    JSON.parse(env.find((e: any) => e.name === "ABRA_CONFIG").value).providers.fixture.settings
      .apiKey,
    "ax-placeholder",
  );
  assert.deepEqual([...new Set(f.state.calls)].sort(), [
    "CreateTask",
    "GetGateway",
    "GetTask",
    "GetWorkspace",
  ]);
});
test("AX recovers a lost create reply once and preserves captured identities across a fresh client", async (t) => {
  const f = await fixture(t);
  f.state.lostCreate = true;
  const actor = await f.client().provision({ issue: "one" }, {});
  assert.deepEqual(await f.client().provision({ issue: "one" }, {}, "writer", actor), actor);
  assert.equal(f.state.creates, 1);
  assert.equal(f.state.calls.filter((call) => call === "CreateTask").length, 1);
  await f.client().resume(actor);
  await f.client().assertRunning(actor);
  await f.client().suspend(actor);
  await assert.rejects(
    f
      .client()
      .provision(
        { issue: "one" },
        { agent: { changed: { description: "changed", mode: "primary" } } },
      ),
    /immutable inputs differ/,
  );
  assert.equal(f.state.mutations, 2);
});
test("AX refuses another creation when an actor is stranded before its Task receipt", async (t) => {
  const f = await fixture(t);
  f.state.orphan = true;
  await assert.rejects(f.client().provision({ issue: "one" }, {}), /did not confirm/);
  await assert.rejects(f.client().provision({ issue: "one" }, {}), /actor exists without/);
  assert.equal(f.state.creates, 1);
});
test("AX refuses replaced Task and native actor incarnations before every lifecycle mutation", async (t) => {
  const f = await fixture(t);
  const client = f.client();
  const actor = await client.provision({ issue: "one" }, {});
  for (const change of [
    () => {
      f.state.task.metadata.uid = uid(7);
    },
    () => {
      f.state.task.metadata.uid = uid(3);
      f.state.task.status.actorUid = uid(8);
    },
    () => {
      f.state.task.status.actorUid = "";
    },
  ]) {
    change();
    for (const method of ["resume", "suspend", "retire", "assertRunning"] as const)
      await assert.rejects(client[method](actor), /incarnation changed/);
  }
  assert.equal(f.state.mutations, 0);
});
test("AX fences changed launch inputs and versioned Workspace or Gateway before resuming", async (t) => {
  const f = await fixture(t);
  const actor = await f.client().provision({ issue: "one" }, {});
  await assert.rejects(
    f.client().resume({ ...actor, profile_uid: AxProfileUid.make(uid(9)) }),
    /launch configuration changed/,
  );
  f.state.task.spec.commands.push("changed");
  await assert.rejects(f.client().resume(actor), /launch configuration changed/);
  f.state.task.spec.commands.pop();
  f.state.workspace.spec.setup.commands.push("changed");
  await assert.rejects(f.client().resume(actor), /versioned AX Workspace changed/);
  f.state.workspace.spec.setup.commands.pop();
  f.state.gateway.metadata.uid = uid(9);
  await assert.rejects(f.client().resume(actor), /versioned AX Gateway changed/);
  assert.equal(f.state.mutations, 0);
});
test("AX deletion reconciliation confirms physical absence and keeps shared resources", async (t) => {
  const f = await fixture(t);
  const actor = await f.client().provision({ issue: "one" }, {});
  f.state.lostDelete = true;
  await assert.rejects(f.client().retire(actor), /did not confirm/);
  f.state.actor = true;
  await assert.rejects(f.client().retire(actor), /deletion is incomplete/);
  f.state.actor = false;
  await f.client().retire(actor);
  assert.ok(f.state.workspace && f.state.gateway);
  assert.equal(f.state.creates, 1);
});
test("AX qualifies writers separately and gives command Tasks no model grant", async (t) => {
  const f = await fixture(t);
  await f.qualify({ workloads: { writer: false, commands: true } });
  await assert.rejects(f.client().provision({ issue: "writer" }, {}), /not qualified/);
  await f.client().provision({ issue: "verifier" }, {}, "commands");
  assert.equal(f.state.task.spec.gateway, undefined);
  assert.deepEqual(
    JSON.parse(f.state.task.spec.env.find((e: any) => e.name === "ABRA_CONFIG").value).providers,
    {},
  );
});
test("AX refuses unqualified edits and credential-bearing provider metadata before creation", async (t) => {
  const f = await fixture(t);
  await f.qualify({ providers: { fixture: { settings: { apiKey: "private-key" } } } });
  await assert.rejects(f.client().provision({ issue: "one" }, {}), /placeholder/);
  assert.equal(f.state.creates, 0);
  await f.qualify();
  f.state.workspace.spec.setup.commands.push("changed");
  await assert.rejects(f.client().provision({ issue: "one" }, {}), /not qualified/);
  assert.equal(f.state.creates, 0);
});
test("captured Task remains attachable when a later default Workspace becomes available", async (t) => {
  const f = await fixture(t);
  const actor = await f.client().provision({ issue: "one" }, {});
  await f.qualify({
    workspace: {
      ...captureAx(sharedValue(fromJson(WorkspaceSchema, f.state.workspace)), sha256Json),
      uid: uid(9),
    },
  });
  assert.deepEqual(await f.client().provision({ issue: "one" }, {}, "writer", actor), actor);
  assert.equal(f.state.creates, 1);
});
test("retained Task admission requires fresh endpoint qualification and preserves custody", async (t) => {
  const f = await fixture(t);
  const identity = { issue: "cutover" };
  const actor = await f.client().provision(identity, {});
  f.state.inputs.endpoints = "new-endpoint-enrollment";
  await assert.rejects(
    f.client().provision(identity, {}, "writer", actor),
    /Qualify the enrolled endpoints/,
  );
  await assert.rejects(
    f.client().assertQualifiedEndpoints(actor),
    /Qualify the enrolled endpoints/,
  );
  assert.equal(f.state.mutations, 0);
  assert.equal(f.state.creates, 1);
  await f.qualify({ inputs: structuredClone(f.state.inputs) });
  assert.deepEqual(await f.client().provision(identity, {}, "writer", actor), actor);
  await f.client().assertQualifiedEndpoints(actor);
});
test("AX inventory is one read-only ListTasks and never wakes non-running Tasks", async (t) => {
  const f = await fixture(t);
  const actor = await f.client().provision({ issue: "one" }, {});
  for (const state of ["QUEUED", "RESUMING", "CRASHED", "DELETING", "SUSPENDED"]) {
    f.state.task.status.state = "TASK_STATE_" + state;
    assert.deepEqual(await f.client().listActorStates(), [
      { name: actor.name, uid: actor.uid, status: state.toLowerCase() },
    ]);
    await assert.rejects(f.client().assertRunning(actor), /stopped/);
  }
  assert.equal(f.state.mutations, 0);
});
test("AX separates capacity and enrollment waits without exposing server details", async (t) => {
  const f = await fixture(t);
  const actor = await f.client().provision({ issue: "one" }, {});
  for (const [code, expected] of [
    [Code.ResourceExhausted, "AX_CAPACITY_WAIT"],
    [Code.PermissionDenied, "AX_CREDENTIAL_WAIT"],
    [Code.Unavailable, "AX_OPERATION_UNCERTAIN"],
  ] as const) {
    f.state.error = code;
    await assert.rejects(
      f.client().resume(actor),
      (e: any) => e.code === expected && !e.message.includes("fixture-private-detail"),
    );
  }
  assert.equal(f.state.mutations, 0);
});
test("AX repeats bounded reads after transport failures without replaying lifecycle mutations", async (t) => {
  for (const code of [Code.Unavailable, Code.Canceled, Code.Aborted]) {
    const f = await fixture(t);
    const actor = await f.client().provision({ issue: "restart" }, {});
    f.state.failedReadCode = code;
    f.state.failedReads = 1;
    f.state.calls.length = 0;
    await f.client().resume(actor);
    assert.deepEqual(f.state.calls, [
      "GetTask",
      "GetTask",
      "GetWorkspace",
      "GetGateway",
      "GetTask",
      "ResumeTask",
      "GetTask",
    ]);
    assert.equal(f.state.creates, 1);
    assert.equal(f.state.mutations, 1);
  }
});

test("a lost Resume reply is reconciled by observing the original Task without replaying the mutation", async (t) => {
  const f = await fixture(t);
  const actor = await f.client().provision({ issue: "resume" }, {});
  f.state.lostResume = true;
  await assert.rejects(f.client().resume(actor), /did not confirm/);
  assert.equal(f.state.calls.filter((call) => call === "ResumeTask").length, 1);
  await f.client().resume(actor);
  assert.equal(f.state.mutations, 1);
});

test("qualification binds Gateway selection, incarnation, enrollment and access declarations before allocation", async (t) => {
  for (const change of [
    (f: Awaited<ReturnType<typeof fixture>>) => {
      f.state.gateway.spec.egress.push({ https: { hostnames: ["changed.test"] } } as never);
    },
    (f: Awaited<ReturnType<typeof fixture>>) => {
      f.state.gateway.metadata.uid = uid(99);
    },
    (f: Awaited<ReturnType<typeof fixture>>) => {
      f.environment.gateway = "gateway-v2";
      f.state.gateway.metadata.name = "gateway-v2";
    },
    (f: Awaited<ReturnType<typeof fixture>>) => {
      f.environment.verification_gateway = "gateway-v1";
    },
    (f: Awaited<ReturnType<typeof fixture>>) => {
      f.state.inputs.principal = "successor";
    },
    (f: Awaited<ReturnType<typeof fixture>>) => {
      f.state.inputs.declarations[1].hash = "changed";
    },
    (f: Awaited<ReturnType<typeof fixture>>) => {
      f.state.inputs.declarations[1].uid = uid(99);
    },
    (f: Awaited<ReturnType<typeof fixture>>) => {
      f.access.qualificationInputs = async () => {
        throw Error("denied");
      };
    },
  ]) {
    const f = await fixture(t);
    change(f);
    await assert.rejects(f.client().provision({ issue: "drift" }, {}));
    assert.equal(f.state.creates, 0);
  }
});
test("historical qualification and changed generated launch contracts refuse without rewriting evidence", async (t) => {
  const f = await fixture(t);
  const path = join(f.environment.state_directory, "ax/native", uid(5) + ".json");
  for (const change of [{ version: 3 }, { launch_contract: "old-generated-contract" }]) {
    await f.qualify(change);
    const before = await readFile(path, "utf8");
    await assert.rejects(f.client().provision({ issue: "version" }, {}), /qualification|qualified/);
    assert.equal(f.state.creates, 0);
    assert.equal(await readFile(path, "utf8"), before);
  }
});

test("AX binds both workload directions before reuse, grants or replacement allocation", async (t) => {
  for (const [original, other] of [
    ["writer", "commands"],
    ["commands", "writer"],
  ] as const) {
    const f = await fixture(t);
    const identity = { issue: "same-operation" };
    f.state.lostCreate = true;
    const actor = await f.client().provision(identity, {}, original);
    assert.deepEqual(await f.client().provision(identity, {}, original, actor), actor);
    const before = structuredClone(f.state.task);
    await assert.rejects(f.client().provision(identity, {}, other), /immutable inputs differ/);
    assert.deepEqual(f.state.task, before);
    assert.equal(f.state.creates, 1);
    assert.equal(f.state.mutations, 0);
    assert.equal(f.state.task.spec.config.abra.workload, original);
  }
});

test("missing, changed or old workload receipts never infer authority", async (t) => {
  const f = await fixture(t);
  const identity = { issue: "unsupported-intent" };
  await f.client().provision(identity, {});
  const original = structuredClone(f.state.task.spec.config.abra);
  const missing = { ...original };
  delete missing.workload;
  for (const invalid of [
    missing,
    { ...original, workload: "unknown" },
    { ...original, version: 2 },
  ]) {
    f.state.task.spec.config.abra = invalid;
    await assert.rejects(f.client().provision(identity, {}), /supported AX launch receipt/);
    assert.equal(f.state.mutations, 0);
    assert.equal(f.state.creates, 1);
  }
});
