import { Agents } from "@abracode/agents";
import { captureConfiguration } from "../../src/config/snapshot.ts";
import { fixtureConfig } from "../helpers/fixture-repository.ts";
import { FakeSpec } from "../helpers/fixture-spec.ts";
import { axFixtureEnvironment, axFixtureTask } from "../helpers/ax-fixture.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "vite-plus/test";
import { Effect } from "effect";
import * as Id from "@abracode/contracts/identities";
import { workerBrowserDirectory } from "@abracode/contracts/workflow/worker-report";
import { sandboxRuntime } from "../../src/sandbox/runtime.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { run } from "../effects.ts";

test("native session creation and refresh authorize only the selected screenshot root for every role", async () => {
  const config = await run(fixtureConfig("/fixture"));
  for (const role of ["explore", "apply", "review", "research"] as const) {
    const profile = await run(
      Effect.gen(function* () {
        const agents = yield* Agents;
        return yield* (yield* agents.get(role)).resolve(role);
      }),
    );
    const f = await retainedExecution({
      configuration_snapshot: { ...captureConfiguration(config), definitions: { [role]: profile } },
    });
    const id = Id.SessionId.make("ses_" + role);
    const assignment = {
      actor_uid: randomUUID(),
      role,
      issue_id: f.execution.issue_id,
      execution_id: f.execution.execution_id,
      generation: 0,
      session_id: id,
      prompt_id: Id.MessageId.make("msg_browser"),
      browser_layout: "external-v1" as const,
    };
    const route = { assignment };
    const permissions: Array<readonly { action: string; resource: string; effect: string }[]> = [];
    const client = {
      session: {
        create: (input: { permissions: (typeof permissions)[number] }) =>
          Effect.sync(() => {
            permissions.push(input.permissions);
            return { id, location: { directory: "/workspace" } };
          }),
        update: (input: { permissions: (typeof permissions)[number] }) =>
          Effect.sync(() => {
            permissions.push(input.permissions);
          }),
      },
    };
    const runtime = sandboxRuntime(
      {} as never,
      {
        resolver: { select: () => Effect.succeed({ kind: "worker", route }) },
        connections: {
          withClient: (_route: unknown, use: (c: typeof client) => Effect.Effect<unknown>) =>
            use(client),
        },
      } as never,
    );
    const unbound = { ...f.execution, configuration_snapshot: undefined };
    await assert.rejects(run(runtime.createSession(unbound, role, id)), /captured role profile/);
    await assert.rejects(
      run(runtime.refreshPermissions(unbound, role, id)),
      /captured role profile/,
    );
    await run(runtime.createSession(f.execution, role, id));
    await run(runtime.refreshPermissions(f.execution, role, id));
    for (const rules of permissions) {
      const roots = rules
        .filter((p) => p.action === "external_directory" && p.effect === "allow")
        .map((p) => p.resource);
      assert.deepEqual(roots, ["/workspace/**", workerBrowserDirectory(assignment) + "/**"]);
      assert.ok(!roots.includes("/tmp/**"));
      assert.ok(!roots.includes("/tmp/abracode-browser/**"));
    }
    assert.equal(permissions.length, 2);
  }
});

test("a role handoff uses the external browser directory and preserves the previous assignment identity", async (t) => {
  const { vi } = await import("vite-plus/test");
  const workspace = await import("../../src/sandbox/workspace.ts");
  const { CodingWorkspace } = await import("../../src/sandbox/coding-workspace.ts");
  const { git, temporaryGit } = await import("@abracode/agents/git-transfer");
  const { writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { Provider } = await import("@opencode/schema/provider");
  const { Model } = await import("@opencode/schema/model");
  const { CrewError } = await import("../../src/domain.ts");
  vi.spyOn(workspace, "nativeWorkerConfig").mockReturnValue(Effect.succeed({ agent: {} }));
  t.onTestFinished(() => {
    vi.restoreAllMocks();
  });
  await temporaryGit(async (root) => {
    await git(root, "init", "-q");
    await writeFile(join(root, "README.md"), "Source");
    await git(root, "add", ".");
    await git(
      root,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@localhost",
      "commit",
      "-qm",
      "Base",
    );
    const base = Id.Commit.make(await git(root, "rev-parse", "HEAD"));
    const f = await retainedExecution({
      openspec_schema_binding: await run(
        new FakeSpec().bind({ openspec_change: Id.ChangeName.make("work-one") }),
      ),
      base_commit: base,
      object_directory: Id.AbsolutePath.make(root),
      session_intent: {
        role: "apply",
        id: Id.SessionId.make("ses_next"),
        prompt: Id.MessageId.make("msg_next"),
      },
      configuration_snapshot: {
        definitions: {},
        digest: "fixture",
        workers: {},
        supervisor: { providerID: Provider.ID.make("fixture"), id: Model.ID.make("fixture") },
        sandbox: axFixtureEnvironment,
      },
    });
    const actor = axFixtureTask("writer");
    const assignment = {
      actor_uid: actor.uid,
      role: "explore" as const,
      issue_id: f.execution.issue_id,
      execution_id: f.execution.execution_id,
      generation: 0,
      session_id: Id.SessionId.make("ses_previous"),
      prompt_id: Id.MessageId.make("msg_previous"),
      browser_layout: "external-v1" as const,
    };
    const route = {
      assignment,
      name: actor.name,
      profile_uid: actor.profile_uid,
      ax: actor.ax,
      environment: f.execution.configuration_snapshot!.sandbox!,
      stopped: "completed" as const,
      completed_head: base,
    };
    const e = await run(
      f.records.commitOwned(f.execution, { sandbox_actor: { current: route, earlier: [] } }),
    );
    const owner = new CodingWorkspace(
      f.records,
      {
        route: (id: string) => Effect.succeed(id === assignment.session_id ? route : undefined),
        tasks: () => ({
          provision: async () => actor,
          resume: async () => {
            throw new CrewError("PROBE", "Stopped after assignment retention");
          },
        }),
      } as never,
      {} as never,
    );
    await assert.rejects(run(owner.prepare(e, {} as never)), /Stopped after assignment retention/);
    const saved = (await run(f.records.execution(e.issue_id)))!;
    assert.equal(saved.sandbox_actor?.current.assignment.browser_layout, assignment.browser_layout);
    assert.deepEqual(saved.sandbox_actor?.earlier[0]?.assignment, assignment);
  });
});
