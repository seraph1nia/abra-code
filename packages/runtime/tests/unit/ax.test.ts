import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, copyFile, chmod, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test, type TestContext } from "vite-plus/test";
import { AbsolutePath } from "@abracode/contracts/identities";
import { Ax, codingInfrastructure } from "../../src/sandbox/ax.ts";
import { SandboxAccess } from "../../src/sandbox/access.ts";
import { sha256Json } from "../../src/digest.ts";

const uid = (n: number) => "00000000-0000-4000-8000-" + n.toString().padStart(12, "0");
test("AX uses the existing private template credential path and keeps Task metadata non-secret", async (t) => {
  const f = await fixture(t);
  assert.ok(codingInfrastructure(f.environment) instanceof Ax);
  await f.client().provision({ issue: "credentials" }, {});
  const state = await f.state();
  const password = state.credentials.containers[0].env.find(
    (e: { name: string }) => e.name === "OPENCODE_SERVER_PASSWORD",
  ).value;
  assert.equal(password.length, 64);
  assert.ok(!JSON.stringify(state.task).includes(password));
  assert.ok(!JSON.stringify(state.task).includes("OPENCODE_SERVER_PASSWORD"));
  assert.equal(state.credentials_created, 1);
});

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "abra-ax-api-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  await Promise.all(["bin", "client", "ax"].map((name) => mkdir(join(root, name))));
  for (const name of ["ax", "kubectl-ate"]) {
    await copyFile("packages/runtime/tests/helpers/ax-cli.mjs", join(root, "bin", name));
    await chmod(join(root, "bin", name), 0o700);
  }
  const environment = {
    mode: "ax" as const,
    state_directory: AbsolutePath.make(root),
    template: "worker-" + "a".repeat(48),
    installation_uid: uid(1),
    atespace: "abra",
    workspace: "workspace-v1",
    gateway: "gateway-v1",
    access_boundary: "isolated-installation" as const,
    profile: "memory" as const,
    ax_port: 18446,
  };
  const template = {
    metadata: { uid: uid(2) },
    containers: [
      {
        image: "localhost/abra-worker@sha256:" + "a".repeat(64),
        command: ["/usr/local/bin/ax-runner"],
      },
    ],
    snapshotConfig: { preferredFidelity: "SNAPSHOT_FIDELITY_MEMORY" },
  };
  const initial = {
    template,
    template_name: environment.template,
    task_uid: uid(3),
    actor_uid: uid(4),
    workspace: {
      metadata: { name: environment.workspace, uid: uid(5), atespace: "abra" },
      spec: { setup: { commands: ["git init -q"] } },
    },
    gateway: {
      metadata: { name: environment.gateway, uid: uid(6), atespace: "abra" },
      spec: { egress: [] },
    },
    applies: 0,
    creates: 0,
    mutations: 0,
  };
  await writeFile(join(root, "server.json"), JSON.stringify(initial));
  await writeFile(join(root, "client/actor.key"), "private-fixture-key");
  await writeFile(join(root, "client/provider.json"), JSON.stringify({ providers: {} }));
  const qualification = {
    schema_version: 1,
    ax_revision: "f4fe6429d4c07442cfefda27ce0d1d9f9aed5868",
    installation_uid: uid(1),
    atespace: "abra",
    template_uid: uid(2),
    template_hash: sha256Json([
      template.containers,
      undefined,
      undefined,
      template.snapshotConfig,
      undefined,
    ]),
    image: template.containers[0].image,
    profile: "memory",
    workloads: { writer: true, commands: true },
  };
  await writeFile(join(root, "ax/qualification.json"), JSON.stringify(qualification));
  const access = new SandboxAccess();
  access.ready = async () => {};
  access.axReady = async () => {};
  t.onTestFinished(() => access.close());
  const client = () => new Ax(environment, access);
  const state = async () => JSON.parse(await readFile(join(root, "server.json"), "utf8"));
  const update = async (change: object) =>
    writeFile(join(root, "server.json"), JSON.stringify({ ...(await state()), ...change }));
  return { root, environment, client, state, update, qualification };
}

test("AX recovers a lost create reply using one Task and preserves its captured identities across a fresh client", async (t) => {
  const f = await fixture(t);
  await f.update({ lost_create_reply: true });
  const actor = await f.client().provision({ issue: "one", generation: 1 }, {});
  assert.equal(actor.ax.task_uid, uid(3));
  assert.equal(actor.uid, uid(4));
  assert.equal((await f.state()).creates, 1);
  assert.deepEqual(
    await f.client().provision({ issue: "one", generation: 1 }, {}, false, actor),
    actor,
  );
  await f.client().resume(actor);
  await f.client().assertRunning(actor);
  await f.client().suspend(actor);
  const before = await f.state();
  assert.equal(before.creates, 1);
  assert.equal(before.applies, 1);
  assert.equal(before.mutations, 2);
  await assert.rejects(
    f.client().provision(
      { issue: "one", generation: 1 },
      {
        agent: { changed: { description: "Changed captured role", mode: "primary" } },
      },
    ),
    /template differs/,
  );
  assert.equal((await f.state()).mutations, 2);
});

test("AX preserves an actor stranded before its Task receipt and refuses another creation", async (t) => {
  const f = await fixture(t);
  await f.update({ orphan: true });
  await assert.rejects(f.client().provision({ issue: "one" }, {}), /did not confirm/);
  await assert.rejects(f.client().provision({ issue: "one" }, {}), /actor exists without/);
  const state = await f.state();
  assert.equal(state.creates, 1);
  assert.equal(state.applies, 1);
  assert.equal(state.mutations, 0);
});

test("AX attachment and lifecycle refuse a replaced Task even when the actor UID survives", async (t) => {
  const f = await fixture(t);
  const client = f.client();
  const actor = await client.provision({ issue: "one" }, {});
  const state = await f.state();
  await f.update({ task: { ...state.task, metadata: { ...state.task.metadata, uid: uid(7) } } });
  await assert.rejects(client.resume(actor), /incarnation changed/);
  await assert.rejects(client.suspend(actor), /incarnation changed/);
  await assert.rejects(client.retire(actor), /incarnation changed/);
  await assert.rejects(client.assertRunning(actor), /incarnation changed/);
  assert.equal((await f.state()).mutations, 0);
});

test("AX refuses empty UIDs and changed versioned Workspace inputs before resuming", async (t) => {
  const f = await fixture(t);
  const actor = await f.client().provision({ issue: "one" }, {});
  const state = await f.state();
  await f.update({ task: { ...state.task, status: { ...state.task.status, actorUid: "" } } });
  await assert.rejects(f.client().resume(actor));
  await f.update({
    task: state.task,
    workspace: { ...state.workspace, spec: { setup: { commands: ["changed"] } } },
  });
  await assert.rejects(f.client().resume(actor), /versioned AX workspace changed/);
  assert.equal((await f.state()).mutations, 0);
});

test("AX reconciles a lost delete reply and leaves shared Workspace, Gateway and template resources intact", async (t) => {
  const f = await fixture(t);
  const actor = await f.client().provision({ issue: "one" }, {});
  await f.update({ lost_delete_reply: true });
  await assert.rejects(f.client().retire(actor), /did not confirm/);
  await f.client().retire(actor);
  const state = await f.state();
  assert.equal(state.task, undefined);
  assert.equal(state.actor, undefined);
  assert.ok(state.workspace && state.gateway && state.template);
  assert.equal(state.credentials, undefined);
  assert.equal(state.credentials_deleted, 1);
  assert.equal(state.mutations, 1);
});

test("AX distinguishes unqualified writers from command-only work and withholds model grants", async (t) => {
  const f = await fixture(t);
  await writeFile(
    join(f.root, "ax/qualification.json"),
    JSON.stringify({ ...f.qualification, workloads: { writer: false, commands: true } }),
  );
  await assert.rejects(f.client().provision({ issue: "writer" }, {}), /not qualified/);
  assert.equal((await f.state()).creates, 0);
  await f.client().provision({ purpose: "verifier" }, {}, true);
  const state = await f.state();
  assert.equal(state.task.spec.gateway, undefined);
  const config = JSON.parse(
    state.credentials.containers[0].env.find(
      (value: { name: string }) => value.name === "ABRA_CONFIG",
    ).value,
  );
  assert.deepEqual(config.providers, {});
});

test("AX keeps model credentials inside the protected template and out of Task metadata", async (t) => {
  const f = await fixture(t);
  const secret = "private-model-fixture-secret";
  await writeFile(
    join(f.root, "client/provider.json"),
    JSON.stringify({
      providers: {
        fixture: {
          package: "@opencode/ai/providers/openai-compatible",
          settings: { baseURL: "https://provider.test/v1", apiKey: secret },
          models: {},
        },
      },
    }),
  );
  await f.client().provision({ issue: "one" }, {});
  const state = await f.state();
  assert.ok(JSON.stringify(state.credentials).includes(secret));
  assert.ok(!JSON.stringify(state.task).includes(secret));
});

test("AX rejects unqualified template edits and corrupted private-template custody before mutation", async (t) => {
  const f = await fixture(t);
  const actor = await f.client().provision({ issue: "template-custody" }, {});
  await assert.rejects(
    f.client().retire({ ...actor, template_uid: uid(9) }),
    /credential template changed/,
  );
  assert.equal((await f.state()).mutations, 0);
  const original = await f.state();
  await f.update({
    template: { ...original.template, resources: { limits: { memoryBytes: "1" } } },
  });
  await assert.rejects(f.client().provision({ issue: "new-template" }, {}), /not qualified/);
  assert.equal((await f.state()).creates, 1);
});

test("AX keeps captured profile qualification usable when a later profile becomes the installation default", async (t) => {
  const f = await fixture(t);
  const actor = await f.client().provision({ issue: "old-profile" }, {});
  await mkdir(join(f.root, "ax/qualifications"));
  await writeFile(
    join(f.root, "ax/qualifications", f.qualification.template_uid + ".json"),
    JSON.stringify(f.qualification),
  );
  await writeFile(
    join(f.root, "ax/qualification.json"),
    JSON.stringify({ ...f.qualification, template_uid: uid(9) }),
  );
  assert.deepEqual(await f.client().provision({ issue: "old-profile" }, {}, false, actor), actor);
  assert.equal((await f.state()).creates, 1);
});

test("AX inventory observes non-running states without adopting or waking their resources", async (t) => {
  const f = await fixture(t);
  const actor = await f.client().provision({ issue: "inventory" }, {});
  const original = await f.state();
  for (const status of ["QUEUED", "INITIALIZING", "READY", "CRASHED", "DELETING", "SUSPENDED"]) {
    await f.update({
      task: {
        ...original.task,
        status: { ...original.task.status, state: "TASK_STATE_" + status },
      },
    });
    assert.deepEqual(await f.client().listActorStates(), [
      { name: actor.name, uid: actor.uid, status: status.toLowerCase() },
    ]);
    await assert.rejects(f.client().assertRunning(actor), /not running|is queued/);
  }
  await f.update({
    actor: undefined,
    task: {
      ...original.task,
      status: { ...original.task.status, actor: "", actorUid: "", state: "TASK_STATE_QUEUED" },
    },
  });
  assert.deepEqual(await f.client().listActorStates(), [
    { name: actor.name, uid: "", status: "queued" },
  ]);
  assert.equal((await f.state()).mutations, 0);
});

test("AX concurrent same-operation provisioning recovers one Task and rejects a late retained generation", async (t) => {
  const f = await fixture(t);
  // Both callers can observe the original intent; neither allocates a different name.
  const [first, second] = await Promise.all([
    f.client().provision({ issue: "concurrent", generation: 1 }, {}),
    f.client().provision({ issue: "concurrent", generation: 1 }, {}),
  ]);
  assert.deepEqual(first, second);
  assert.equal((await f.state()).creates, 1);
  await assert.rejects(
    f.client().provision({ issue: "concurrent", generation: 2 }, {}, false, first),
    /retained AX Task is missing/,
  );
  assert.equal((await f.state()).creates, 1);
});

test("AX separates capacity, enrollment and Workspace waits without exposing server details or granting admission", async (t) => {
  const f = await fixture(t);
  const actor = await f.client().provision({ issue: "waits" }, {});
  for (const [error_code, expected] of [
    ["ResourceExhausted", "AX_CAPACITY_WAIT"],
    ["PermissionDenied", "AX_CREDENTIAL_WAIT"],
    ["Unavailable", "AX_OPERATION_UNCERTAIN"],
  ]) {
    await f.update({ error_code });
    await assert.rejects(
      f.client().resume(actor),
      (error: Error) =>
        "code" in error &&
        error.code === expected &&
        !error.message.includes("fixture-private-detail"),
    );
  }
  await f.update({ error_code: undefined });
  const original = await f.state();
  for (const [conditions, expected] of [
    [[], "AX_INITIALIZING"],
    [[{ type: "WorkspaceReady", status: "False", reason: "SetupFailed" }], "AX_WORKSPACE_SETUP"],
  ] as const) {
    await f.update({
      task: {
        ...original.task,
        status: { ...original.task.status, state: "TASK_STATE_RUNNING", conditions },
      },
    });
    await assert.rejects(
      f.client().assertRunning(actor),
      (error: Error) => "code" in error && error.code === expected,
    );
  }
  assert.equal((await f.state()).mutations, 0);
});
