import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { test } from "vite-plus/test";
import * as Id from "@abracode/contracts/identities";
import {
  AssignmentResolver,
  selectAssignment,
  assignmentRole,
  type Route,
} from "../../src/sandbox/assignments.ts";
import { Records } from "../../src/storage/store.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";

async function assigned() {
  const f = await retainedExecution();
  const route: Route = {
    name: "writer",
    template_uid: randomUUID(),
    environment: {
      mode: "substrate",
      state_directory: Id.AbsolutePath.make("/fixture"),
      template: "worker-" + "b".repeat(48),
    },
    assignment: {
      issue_id: f.execution.issue_id,
      execution_id: f.execution.execution_id,
      generation: f.execution.control_generation,
      actor_uid: randomUUID(),
      session_id: Id.SessionId.make("ses_writer"),
      prompt_id: Id.MessageId.make("msg_writer"),
      role: "explore",
    },
  };
  return { ...f, route };
}
test("selection separates central, missing worker, shared writer history and independent Review", async () => {
  const { execution, route } = await assigned();
  const apply: Route = {
    ...route,
    assignment: { ...route.assignment, role: "apply", session_id: Id.SessionId.make("ses_apply") },
  };
  const e = {
    ...execution,
    sandbox_actor: { current: apply, earlier: [{ ...route, stopped: "completed" as const }] },
  };
  assert.equal(selectAssignment(undefined, route.assignment.session_id).kind, "central");
  assert.equal(selectAssignment(execution, route.assignment.session_id).kind, "unavailable");
  const prior = selectAssignment(e, route.assignment.session_id);
  assert.equal(prior.kind === "worker" && prior.disposition, "completed");
  const writer = selectAssignment(e, apply.assignment.session_id);
  assert.equal(writer.kind === "worker" && writer.role, "apply");
  const review: Route = {
    ...route,
    name: "review",
    template_uid: randomUUID(),
    assignment: {
      ...route.assignment,
      role: "review",
      actor_uid: randomUUID(),
      session_id: Id.SessionId.make("ses_review"),
    },
  };
  assert.equal(
    selectAssignment(
      {
        ...e,
        sandbox_actor: {
          current: review,
          earlier: [...e.sandbox_actor.earlier, { ...apply, stopped: "completed" }],
        },
      },
      review.assignment.session_id,
    ).kind,
    "worker",
  );
  assert.equal(
    selectAssignment(
      { ...e, sandbox_actor: { ...e.sandbox_actor, current: { ...apply, stopped: "paused" } } },
      apply.assignment.session_id,
    ).kind,
    "worker",
  );
  assert.equal(assignmentRole({ ...apply.assignment, role: undefined }), "apply");
});

test("AX retained routes require their captured Task custody while old direct history remains selectable", async () => {
  const { records, execution, route } = await assigned();
  const installation = randomUUID();
  const ax: Route = {
    ...route,
    environment: {
      ...route.environment,
      mode: "ax",
      installation_uid: installation,
      atespace: "abra",
      workspace: "workspace-v1",
      gateway: "gateway-v1",
      access_boundary: "isolated-installation",
      profile: "memory",
      ax_port: 18446,
    },
    ax: { installation_uid: installation, atespace: "abra", task_uid: randomUUID() },
  };
  const saved = await Effect.runPromise(
    records.commitOwned(execution, { sandbox_actor: { current: ax, earlier: [] } }),
  );
  const resolver = new AssignmentResolver(records);
  const recovered = await Effect.runPromise(resolver.route(ax.assignment.session_id));
  assert.deepEqual(recovered, ax);
  assert.equal(
    selectAssignment(
      { ...saved, sandbox_actor: { current: { ...ax, ax: undefined }, earlier: [] } },
      ax.assignment.session_id,
    ).kind,
    "unavailable",
  );
  assert.equal(
    selectAssignment(
      {
        ...saved,
        sandbox_actor: {
          current: { ...ax, ax: { ...ax.ax!, installation_uid: randomUUID() } },
          earlier: [],
        },
      },
      ax.assignment.session_id,
    ).kind,
    "unavailable",
  );
  assert.equal(
    selectAssignment(
      { ...saved, sandbox_actor: { current: route, earlier: [] } },
      route.assignment.session_id,
    ).kind,
    "worker",
  );
  assert.deepEqual(
    await Effect.runPromise(resolver.route(ax.assignment.session_id)),
    ax,
    "A legacy direct read cannot retarget or rewrite the AX execution",
  );
});
test("ambiguous sessions, UID conflicts and generation mismatch cannot select a resource", async () => {
  const { execution, route } = await assigned();
  const session = route.assignment.session_id;
  const select = (current: Route, earlier: Route[] = []) =>
    selectAssignment({ ...execution, sandbox_actor: { current, earlier } }, session);
  assert.equal(select(route, [route]).kind, "unavailable");
  assert.equal(
    select(route, [
      {
        ...route,
        assignment: {
          ...route.assignment,
          actor_uid: randomUUID(),
          session_id: Id.SessionId.make("ses_other"),
        },
      },
    ]).kind,
    "unavailable",
  );
  assert.equal(
    select({
      ...route,
      assignment: { ...route.assignment, generation: execution.control_generation + 1 },
    }).kind,
    "unavailable",
  );
  assert.equal(
    select({
      ...route,
      assignment: { ...route.assignment, execution_id: Id.ExecutionId.make("foreign") },
    }).kind,
    "unavailable",
  );
});
test("route reads preserve legacy representation and cached lookups revalidate owned records", async () => {
  const { records, execution, route } = await assigned();
  const { role: _role, ...legacy } = route.assignment;
  const r = { ...route, assignment: legacy };
  let e = await Effect.runPromise(
    records.commitOwned(execution, { sandbox_actor: { current: r, earlier: [] } }),
  );
  const resolver = new AssignmentResolver(records);
  const key = Id.StorageKey.make(`execution/${execution.issue_id}`);
  await Effect.runPromise(
    records.store.set(key, {
      ...e,
      future_field: null,
      sandbox_actor: {
        ...e.sandbox_actor,
        future_capture: { immutable: true },
        current: { ...r, future_route: null, assignment: { ...legacy, future_binding: "keep" } },
      },
    }),
  );
  const before = JSON.stringify(await Effect.runPromise(records.export));
  assert.equal(
    (await Effect.runPromise(resolver.route(legacy.session_id)))?.assignment.role,
    undefined,
  );
  assert.equal(JSON.stringify(await Effect.runPromise(records.export)), before);
  e = (await Effect.runPromise(records.execution(execution.issue_id)))!;
  e = await Effect.runPromise(records.commitOwned(e, { retry_instructions: "unrelated update" }));
  const raw = await Effect.runPromise(records.store.get(key));
  assert.deepEqual(JSON.parse(JSON.stringify(raw)).sandbox_actor.future_capture, {
    immutable: true,
  });
  assert.equal(
    JSON.parse(JSON.stringify(raw)).sandbox_actor.current.assignment.future_binding,
    "keep",
  );
  assert.equal(JSON.parse(JSON.stringify(raw)).future_field, null);
  e = await Effect.runPromise(
    records.commitOwned(e, {
      sandbox_actor: {
        ...e.sandbox_actor!,
        current: { ...e.sandbox_actor!.current, stopped: "paused" },
      },
    }),
  );
  await assert.rejects(Effect.runPromise(resolver.assertActive(r)), /assignment changed/);
  assert.equal((await Effect.runPromise(resolver.route(legacy.session_id)))?.stopped, "paused");
});
test("a session retained by two issues remains ambiguous after warm lookup", async () => {
  const { records, execution, route } = await assigned();
  await Effect.runPromise(
    records.commitOwned(execution, { sandbox_actor: { current: route, earlier: [] } }),
  );
  const resolver = new AssignmentResolver(records);
  assert.equal(
    (await Effect.runPromise(resolver.select(route.assignment.session_id))).kind,
    "worker",
  );
  const peer = new Records(records.store, records.coordination);
  const issue = Id.IssueId.make("second");
  const id = Id.ExecutionId.make("second");
  await Effect.runPromise(
    peer.create({
      ...execution,
      issue_id: issue,
      execution_id: id,
      sandbox_actor: {
        current: {
          ...route,
          assignment: { ...route.assignment, issue_id: issue, execution_id: id },
        },
        earlier: [],
      },
    }),
  );
  await assert.rejects(
    Effect.runPromise(resolver.select(route.assignment.session_id)),
    /multiple executions/,
  );
});
test("native dispatch never falls back for a managed session with a missing route", async (t) => {
  const { fixture } = await import("../fixtures.ts");
  const { run } = await import("../effects.ts");
  const { NativeRuntime } = await import("../../src/opencode/runtime.ts");
  const { sandboxRuntime } = await import("../../src/sandbox/runtime.ts");
  const { sandboxServices } = await import("../../src/sandbox/services.ts");
  const { vi } = await import("vite-plus/test");
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const { execution, route } = await assigned();
  await Effect.runPromise(
    f.records.create({ ...execution, apply_session_id: route.assignment.session_id }),
  );
  const native = new NativeRuntime(
    {} as import("@opencode/plugin/effect/plugin").Context,
    f.config,
    f.records,
  );
  const prompt = vi.spyOn(native, "prompt").mockReturnValue(Effect.void);
  t.onTestFinished(async () => prompt.mockRestore());
  const services = sandboxServices(f.records);
  t.onTestFinished(() => Effect.runPromise(services.close));
  const runtime = sandboxRuntime(native, services, f.config);
  await assert.rejects(
    Effect.runPromise(
      runtime.prompt(
        route.assignment.session_id,
        "private worker prompt",
        route.assignment.prompt_id,
      ),
    ),
    /actor route/,
  );
  assert.equal(prompt.mock.calls.length, 0);
  const preparing = (await Effect.runPromise(f.records.execution(execution.issue_id)))!;
  await Effect.runPromise(
    f.records.commitOwned(preparing, {
      session_intent: {
        role: "apply",
        id: route.assignment.session_id,
        prompt: route.assignment.prompt_id,
      },
    }),
  );
  await assert.rejects(
    Effect.runPromise(
      runtime.prompt(route.assignment.session_id, "preparing prompt", route.assignment.prompt_id),
    ),
    /no actor route yet/,
  );
  assert.equal(prompt.mock.calls.length, 0);
  const central = Id.SessionId.make("ses_management");
  await Effect.runPromise(runtime.prompt(central, "management prompt", route.assignment.prompt_id));
  assert.equal(prompt.mock.calls[0][0], central);
});
test("unreadable retained worker claims refuse central fallback without rewriting evidence", async () => {
  const { records, execution, route } = await assigned();
  const key = Id.StorageKey.make(`execution/${execution.issue_id}`);
  for (const schema_version of [1, 99]) {
    const raw = {
      ...execution,
      schema_version,
      apply_session_id: route.assignment.session_id,
      sandbox_actor: { current: { ...route, environment: null }, earlier: [] },
      future_capture: null,
    };
    await Effect.runPromise(records.store.set(key, raw));
    const resolver = new AssignmentResolver(records);
    await assert.rejects(
      Effect.runPromise(resolver.select(route.assignment.session_id)),
      /unreadable retained record/,
    );
    assert.deepEqual(await Effect.runPromise(records.store.get(key)), raw);
    assert.equal(
      (await Effect.runPromise(resolver.select(Id.SessionId.make("ses_unrelated_central")))).kind,
      "central",
    );
  }
});

test("retained preparation can provision its absent route but never admits a central native session", async () => {
  const { records, execution, route } = await assigned();
  const intent = {
    role: "apply" as const,
    id: route.assignment.session_id,
    prompt: route.assignment.prompt_id,
  };
  let e = await Effect.runPromise(records.commitOwned(execution, { session_intent: intent }));
  const resolver = new AssignmentResolver(records);
  assert.equal((await Effect.runPromise(resolver.select(intent.id))).kind, "preparing");
  assert.equal(await Effect.runPromise(resolver.route(intent.id)), undefined);
  assert.equal(
    selectAssignment({ ...e, explore_session_id: intent.id }, intent.id).kind,
    "unavailable",
  );
  e = await Effect.runPromise(
    records.commitOwned(e, { session_intent: { ...intent, native_started: true } }),
  );
  assert.equal((await Effect.runPromise(resolver.select(intent.id))).kind, "unavailable");
  await assert.rejects(Effect.runPromise(resolver.route(intent.id)), /actor route/);
});

test("warm assignment lookup refuses a peer's unreadable conflicting claim", async () => {
  const { records, execution, route } = await assigned();
  await Effect.runPromise(
    records.commitOwned(execution, { sandbox_actor: { current: route, earlier: [] } }),
  );
  const resolver = new AssignmentResolver(records);
  assert.equal(
    (await Effect.runPromise(resolver.select(route.assignment.session_id))).kind,
    "worker",
  );
  const peer = new Records(records.store, records.coordination);
  const issue = Id.IssueId.make("unreadable-peer");
  const conflicting = await Effect.runPromise(
    peer.create({
      ...execution,
      issue_id: issue,
      execution_id: Id.ExecutionId.make("unreadable-peer"),
      apply_session_id: route.assignment.session_id,
    }),
  );
  await Effect.runPromise(
    records.store.set(Id.StorageKey.make(`execution/${issue}`), {
      ...conflicting,
      schema_version: 99,
    }),
  );
  await assert.rejects(
    Effect.runPromise(resolver.select(route.assignment.session_id)),
    /unreadable retained record/,
  );
});
