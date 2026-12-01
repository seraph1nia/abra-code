import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test, type TestContext } from "vite-plus/test";
import { Code, ConnectError } from "@connectrpc/connect";
import { AbsolutePath } from "@abracode/contracts/identities";
import { Ax } from "../../src/sandbox/ax.ts";
import { SandboxAccess } from "../../src/sandbox/access.ts";
import { nativeProtocolMarker } from "../../src/sandbox/task.ts";
import { sha256Json } from "../../src/digest.ts";
import { axFixtureEnvironment } from "../helpers/ax-fixture.ts";

import { axRelease, captureAx } from "../../src/sandbox/ax-contract.ts";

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
    workspace: captureAx(workspace, sha256Json),
    gateway: captureAx(gateway, sha256Json),
    verification_gateway: null,
    inputs,
    profile_uid: uid(2),
    profile: "memory",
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
  const call = async (method: string, input: any) => {
    state.calls.push(method);
    if (method === "GetTask" && state.failedReads-- > 0)
      throw new ConnectError("dying forward", state.failedReadCode);
    if (state.error) throw new ConnectError("fixture-private-detail", state.error);
    if (method === "GetWorkspace") return state.workspace;
    if (method === "GetGateway") return state.gateway;
    if (method === "ListTasks") return { tasks: state.task ? [state.task] : [] };
    if (method === "CreateTask") {
      if (state.task) throw new ConnectError("exists", Code.AlreadyExists);
      state.creates++;
      state.actor = true;
      if (state.orphan) throw new ConnectError("lost", Code.Unavailable);
      state.task = {
        ...input.task,
        metadata: { ...input.task.metadata, uid: uid(3) },
        status: {
          actor: input.task.metadata.name,
          actorUid: uid(4),
          state: "TASK_STATE_SUSPENDED",
          conditions: [{ type: "Ready", status: "True" }],
        },
      };
      if (state.lostCreate) throw new ConnectError("lost", Code.Unavailable);
      return state.task;
    }
    if (!state.task) throw new ConnectError("absent", Code.NotFound);
    if (method === "GetTask") return state.task;
    state.mutations++;
    if (method === "ResumeTask") {
      state.task.status.state = "TASK_STATE_RUNNING";
      if (state.lostResume) throw new ConnectError("lost reply", Code.Aborted);
    } else if (method === "SuspendTask") state.task.status.state = "TASK_STATE_SUSPENDED";
    else if (method === "DeleteTask") {
      state.task = undefined;
      state.actor = false;
      if (state.lostDelete) throw new ConnectError("lost", Code.Unavailable);
    } else throw Error("unexpected API " + method);
    return {};
  };
  const client = () => new Ax(environment, access, { call });
  return { root, environment, client, state, qualify, access, call };
}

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
  assert.deepEqual(await f.client().provision({ issue: "one" }, {}, false, actor), actor);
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
    f.client().resume({ ...actor, profile_uid: uid(9) }),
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
  await f.client().provision({ issue: "verifier" }, {}, true);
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
  await f.qualify({ workspace: { ...captureAx(f.state.workspace, sha256Json), uid: uid(9) } });
  assert.deepEqual(await f.client().provision({ issue: "one" }, {}, false, actor), actor);
  assert.equal(f.state.creates, 1);
});
test("AX inventory is one read-only ListTasks and never wakes non-running Tasks", async (t) => {
  const f = await fixture(t);
  const actor = await f.client().provision({ issue: "one" }, {});
  for (const state of ["QUEUED", "INITIALIZING", "CRASHED", "DELETING", "SUSPENDED"]) {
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
      f.state.gateway.spec.egress.push({ changed: true } as never);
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
test("qualification version mismatches refuse before Task allocation", async (t) => {
  const f = await fixture(t);
  await f.qualify({ version: 2 });
  await assert.rejects(f.client().provision({ issue: "version" }, {}), /qualification/);
  assert.equal(f.state.creates, 0);
});
