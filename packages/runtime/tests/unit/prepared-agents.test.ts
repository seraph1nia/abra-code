import { goal as workGoal } from "../helpers/work-goal.ts";
import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Effect, Layer, Schema } from "effect";
import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { Agents, makeAgent, makeCatalog, customTool } from "@abracode/agents";
import { definitions, sourcesLayer, bundledSkills } from "@abracode/agents/bundled";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { Capacity } from "../../src/workflow/capacity.ts";
import { fixtureConfig, fixture } from "../fixtures.ts";
import { run } from "../effects.ts";
import { join } from "node:path";
import type { AgentDefinition } from "@abracode/agents";
import { CrewError } from "../../src/domain.ts";
import { ConfigurationSnapshotSchema } from "../../src/config/snapshot.ts";
import * as Id from "@abracode/contracts/identities";
const specialistTool = customTool({
  id: "inspect-assignment",
  revision: "1",
  description: "Read-only assignment inspection",
  action: "read",
  input: Schema.Struct({ value: Schema.String }),
  output: Schema.Struct({ value: Schema.String }),
  run: (input) => Effect.succeed(input),
});

const catalog = (
  assets: string,
  context: NonNullable<AgentDefinition["context"]>,
  denials: readonly string[] = [],
  additional: readonly AgentDefinition[] = [],
) =>
  Effect.gen(function* () {
    const agents = yield* Effect.forEach(
      [
        ...definitions,
        {
          ...definitions[1],
          customTools: [specialistTool],
          deny: denials,
          skills: [{ name: "browser" }, { name: "verification", preload: true }],
          id: "specialist",
          revision: "fixture-1",
          context,
        },
        ...additional,
      ],
      (definition) => makeAgent(definition),
    );
    return yield* makeCatalog(agents);
  }).pipe(
    Effect.provide(
      Layer.mergeAll(NodeFileSystem.layer, NodePath.layer, sourcesLayer(bundledSkills, assets)),
    ),
  );

test("catalog-dependent unknown/incompatible selections fail before native admission without running unassigned providers", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  let providers = 0;
  const agents = await run(
    catalog(join(f.root, "packages/agents/assets"), () =>
      Effect.sync(() => {
        providers++;
        return [];
      }),
    ),
  );
  for (const [definition, code] of [
    ["unknown-definition", "UNKNOWN_DEFINITION"],
    ["review", "INCOMPATIBLE_ROLE"],
  ]) {
    f.config.workers.apply = { definition };
    const { id: issue } = await run(f.work.create(workGoal(`selection-${definition}`)));
    const result = await run(
      f.controller.execution
        .start(issue)
        .pipe(Effect.provideService(Agents, agents), Effect.result),
    );
    assert.equal(result._tag, "Failure", "Expected admission errors remain typed, not defects");
    if (result._tag !== "Failure") assert.fail("Expected typed admission failure");
    assert.ok(result.failure instanceof CrewError);
    assert.equal(result.failure.code, code);
    assert.match(result.failure.message, /workers.apply.definition/);
  }
  assert.equal(providers, 0);
  assert.equal(f.runtime.creates, 0);
  assert.equal(f.runtime.prompts, 0);
});

test("unreadable captured instruction sources fail as typed admission diagnostics before sessions or providers", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  let providers = 0;
  const agents = await run(
    catalog(
      join(f.root, "packages/agents/assets"),
      () =>
        Effect.sync(() => {
          providers++;
          return [];
        }),
      [],
      [{ ...definitions[1], id: "unreadable", instructions: [{ file: "missing.md" }] }],
    ),
  );
  f.config.workers.explore = { definition: "unreadable" };
  const { id: issue } = await run(f.work.create(workGoal("unreadable-selection")));
  const result = await run(
    f.controller.execution.start(issue).pipe(Effect.provideService(Agents, agents), Effect.result),
  );
  assert.equal(result._tag, "Failure");
  if (result._tag !== "Failure") assert.fail("Expected typed source failure");
  assert.ok(result.failure instanceof CrewError);
  assert.equal(result.failure.code, "SOURCE");
  assert.match(
    result.failure.message,
    /workers.explore.definition: Cannot read instruction source/,
  );
  assert.equal(f.runtime.creates, 0);
  assert.equal(f.runtime.prompts, 0);
  assert.equal(providers, 0);
});

test("superseded cleanup cannot release a replacement or uncertain admission", async () => {
  let { execution, records } = await retainedExecution({
    capacity_reservation: { role: "explore", generation: 0, status: "preparing" },
  });
  const capacity = new Capacity(await run(fixtureConfig("/fixture")), records);
  const stale = structuredClone(execution);
  execution = await run(records.commitControl(execution));
  await assert.rejects(run(capacity.releasePreparation(stale, "explore")), /superseded/);
  execution = {
    ...execution,
    capacity_reservation: {
      role: "explore",
      generation: execution.control_generation,
      status: "uncertain",
    },
  };
  execution = await run(records.saveOwned(execution, ["capacity_reservation"]));
  await assert.rejects(run(capacity.releasePreparation(execution, "explore")), /superseded/);
  assert.deepEqual(
    (await run(records.execution(execution.issue_id)))!.capacity_reservation,
    execution.capacity_reservation,
  );
});

test("AX preparation retains capacity when its original Task receipt may have been lost", async (t) => {
  const { sandboxServices } = await import("../../src/sandbox/services.ts");
  const snapshot = Schema.decodeSync(ConfigurationSnapshotSchema)({
    digest: "ax-intent",
    supervisor: { providerID: "fixture", id: "fixture" },
    workers: {},
    sandbox: {
      mode: "ax",
      state_directory: "/fixture",
      installation_uid: "00000000-0000-4000-8000-000000000001",
      atespace: "abra",
      workspace: "workspace-v1",
      gateway: "gateway-v1",
      access_boundary: "isolated-installation",
      ax_port: 18446,
    },
  });
  const { execution, records } = await retainedExecution({
    configuration_snapshot: snapshot,
    capacity_reservation: { role: "explore", generation: 0, status: "preparing" },
    session_intent: {
      role: "explore",
      id: Id.SessionId.make("ses_axintent"),
      prompt: Id.MessageId.make("msg_axintent"),
    },
  });
  const capacity = new Capacity(await run(fixtureConfig("/fixture")), records);
  await run(capacity.releasePreparation(execution, "explore"));
  assert.deepEqual(
    (await run(records.execution(execution.issue_id)))!.capacity_reservation,
    execution.capacity_reservation,
  );
  const services = sandboxServices(records);
  t.onTestFinished(() => run(services.close));
  await assert.rejects(
    run(services.lifecycle.stopSession(execution, execution.session_intent!.id, "interrupted")),
    /no confirmed Task receipt/,
  );
  assert.deepEqual(
    (await run(records.execution(execution.issue_id)))!.capacity_reservation,
    execution.capacity_reservation,
  );
});

test("configured admission resolves its catalog at assembly even without an ambient override", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const { id } = await run(f.work.create(workGoal("assembled-catalog")));
  // Preparation needs an ambient catalog for its provider; selection was captured at admission.
  await Effect.runPromiseExit(f.controller.execution.start(id));
  const e = await run(f.records.execution(id));
  assert.ok(e?.configuration_snapshot?.definitions?.explore);
});

test("managed admission without AX configuration creates no host worker or prompt", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const { id } = await run(f.work.create(workGoal("ax-required")));
  await assert.rejects(
    run(f.controller.execution.start(id)),
    /require qualified AX coding_execution configuration/,
  );
  assert.equal(f.runtime.creates, 0);
  assert.equal(f.runtime.prompts, 0);
  assert.equal((await run(f.records.execution(id)))?.capacity_reservation, undefined);
});
