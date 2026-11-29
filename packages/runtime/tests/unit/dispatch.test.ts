import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Schema } from "effect";
import { resolveConfig } from "../../src/config/load.ts";
import {
  DispatchProfilesSchema,
  normalizeDispatch,
  resolveDispatch,
  validateDispatch,
} from "../../src/config/dispatch.ts";
import { WorkerModelSchema } from "@abracode/contracts/primitives";
import { captureConfiguration } from "../../src/config/snapshot.ts";
import { normalizeIssue } from "../../src/work/model.ts";
import { fixture } from "../fixtures.ts";
import { run } from "../effects.ts";
import * as Id from "@abracode/contracts/identities";
const model = (id: string, variant?: string) =>
  Schema.decodeSync(WorkerModelSchema)({
    providerID: "fixture",
    id,
    ...(variant ? { variant } : {}),
  });
const yaml = `version: 1
models:
  default: {providerID: fixture, id: default, variant: base}
  overrides:
    apply: {providerID: fixture, id: role, variant: role-variant}
profiles:
  careful: {role: apply, model: {providerID: fixture, id: profile, variant: high}}
  quick: {role: research, model: {providerID: fixture, id: quick}}
`;
const config = () => run(resolveConfig("/installation", "/installation/abracode.yaml", yaml));

test("dispatch rejects empty/incomplete/ambiguous selectors, unknown roles and permission-bearing profiles", async () => {
  for (const bad of [
    {},
    { apply: {} },
    { apply: { model: { id: "missing-provider" } } },
    { apply: { model: model("x"), profile: "careful" } },
    { supervisor: { model: model("x") } },
    { apply: { model: model("x"), tools: ["shell"] } },
  ])
    assert.throws(() => normalizeDispatch(bad), { code: "DISPATCH" });
  assert.throws(() =>
    Schema.decodeUnknownSync(DispatchProfilesSchema, { onExcessProperty: "error" })({
      bad: { role: "apply", model: model("x"), tools: ["shell"] },
    }),
  );
  assert.throws(() =>
    Schema.decodeUnknownSync(DispatchProfilesSchema)(
      Object.fromEntries(
        Array.from({ length: 33 }, (_, i) => [`p${i}`, { role: "apply", model: model("x") }]),
      ),
    ),
  );
  const c = await config();
  assert.throws(() => validateDispatch(c, normalizeDispatch({ apply: { profile: "unknown" } })), {
    code: "DISPATCH_PROFILE",
  });
  assert.throws(() => validateDispatch(c, normalizeDispatch({ apply: { profile: "quick" } })), {
    code: "DISPATCH_ROLE",
  });
  for (const selection of ["unknown", "quick"])
    await assert.rejects(
      run(
        resolveConfig(
          "/installation",
          "/installation/abracode.yaml",
          yaml +
            `repositories:\n  - id: api\n    path: /repository\n    dispatch: {apply: {profile: ${selection}}}\n`,
        ),
      ),
      /Dispatch profile/,
    );
});

test("complete task/model/profile precedence preserves variants only from the chosen selection", async () => {
  const c = await config();
  for (const row of [
    {
      role: "research" as const,
      repository: undefined,
      task: undefined,
      id: "default",
      variant: "base",
      source: "default",
    },
    {
      role: "apply" as const,
      repository: undefined,
      task: undefined,
      id: "role",
      variant: "role-variant",
      source: "role_override",
    },
    {
      role: "apply" as const,
      repository: { apply: { model: model("repository") } },
      task: undefined,
      id: "repository",
      variant: undefined,
      source: "repository.model",
    },
    {
      role: "apply" as const,
      repository: normalizeDispatch({ apply: { profile: "careful" } }),
      task: undefined,
      id: "profile",
      variant: "high",
      source: "repository.profile",
    },
    {
      role: "apply" as const,
      repository: { apply: { model: model("repository") } },
      task: normalizeDispatch({ apply: { profile: "careful" } }),
      id: "profile",
      variant: "high",
      source: "task.profile",
    },
    {
      role: "apply" as const,
      repository: normalizeDispatch({ apply: { profile: "careful" } }),
      task: { apply: { model: model("task") } },
      id: "task",
      variant: undefined,
      source: "task.model",
    },
  ]) {
    const selected = resolveDispatch(c, row.role, row.repository, row.task);
    assert.equal(selected.model.id, row.id);
    assert.equal(selected.model.variant, row.variant);
    assert.equal(selected.provenance.source, row.source);
  }
  const snapshot = captureConfiguration(c, normalizeDispatch({ apply: { profile: "careful" } }));
  assert.equal(snapshot.workers.apply.model.id, "profile");
  assert.equal(snapshot.dispatch_sources.apply.profile, "careful");
  c.profiles = Schema.decodeSync(DispatchProfilesSchema)({
    careful: { role: "apply", model: model("changed") },
  });
  assert.equal(snapshot.workers.apply.model.id, "profile");
});

test("normalized dispatch order is part of stable task request identity", () => {
  const first = normalizeIssue({
    repository_id: "api",
    title: "Task",
    description: "Goal",
    workflow_policy: "full-openspec",
    priority: 2,
    dependencies: [],
    request_id: "dispatch-request",
    dispatch: {
      apply: { model: { providerID: "fixture", id: "task", variant: "high" } },
      research: { profile: "quick" },
    },
  });
  const second = normalizeIssue({
    ...first,
    dispatch: {
      research: { profile: "quick" },
      apply: { model: { variant: "high", id: "task", providerID: "fixture" } },
    },
  });
  assert.equal(JSON.stringify(first), JSON.stringify(second));
});

test("an explicit empty repository dispatch clears defaults while task selectors stay nonempty", async (t) => {
  const f = await run(fixture);
  t.onTestFinished(() => run(f.close()));
  const project = (await run(f.records.project(Id.RepositoryId.make("api"))))!;
  const set = await run(
    f.onboarding.register({
      id: project.id,
      path: project.path,
      dispatch: { apply: { model: model("repository") } },
    }),
  );
  assert.equal(set.project.dispatch?.apply?.model?.id, "repository");
  const cleared = await run(
    f.onboarding.register({ id: project.id, path: project.path, dispatch: {} }),
  );
  assert.deepEqual(cleared.project.dispatch, {});
  assert.throws(() => normalizeDispatch({}));
});
