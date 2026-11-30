import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { Effect, Schema } from "effect";
import { Skill } from "@opencode/schema/skill";
import { readFile } from "../../src/filesystem.ts";
import * as Id from "@abracode/contracts/identities";
import { engineeringSkillIds } from "@abracode/agents/engineering-skills";
import { resolveSkills, missingTools } from "../../src/opencode/worker-environment.ts";
import { ConfigInputSchema } from "../../src/config/contracts.ts";
import { run } from "../effects.ts";

test("required skills resolve by native ID at the worker location without granting tools", async () => {
  const id = Skill.ID.make("specialist");
  const config = { required_skills: [id] };
  const skill = {
    id,
    name: Skill.Name.make("different-name"),
    path: Id.AbsolutePath.make("/worker/skill.md"),
    content: "Useful guidance",
  };
  const browser = { ...skill, id: Skill.ID.make("abra-browser") };
  for (const inventory of [
    [browser],
    [browser, skill, skill],
    [browser, { ...skill, content: " " }],
  ])
    await assert.rejects(
      run(resolveSkills("research", "research-only", config, inventory, "/worker")),
      /specialist.*workers.research.required_skills/,
    );
  const result = await run(
    resolveSkills("research", "research-only", config, [browser, skill], "/worker"),
  );
  assert.equal(result.skills[0].loading, "unobserved");
  assert.ok(
    !result.tools.flatMap((group) => group.any_of).includes(Id.ToolName.make("abra_work_finish")),
  );
  assert.throws(() =>
    Schema.decodeSync(ConfigInputSchema)({
      version: 1,
      models: { default: { providerID: "fake", id: "fixture" } },
      workers: { apply: { required_tools: [{ any_of: [] }] } },
    }),
  );
  assert.doesNotThrow(() =>
    Schema.decodeSync(ConfigInputSchema)({
      version: 1,
      models: { default: { providerID: "fake", id: "fixture" } },
      workers: { apply: { agent: "build" } },
    }),
  );
  assert.deepEqual(
    missingTools(
      [{ any_of: [Id.ToolName.make("edit"), Id.ToolName.make("patch")], source: "policy" }],
      ["patch"],
    ),
    [],
  );
});

test("example configuration decodes with role prerequisites", async () => {
  const { parseYaml } = await import("../../src/config/contracts.ts");
  const { capabilityRequirements } = await import("../../src/opencode/role-policy.ts");
  const example = await run(
    readFile("abracode.example.yaml", "utf8").pipe(
      Effect.flatMap((text) => parseYaml(text, "Example")),
    ),
  );
  const config = Schema.decodeUnknownSync(ConfigInputSchema)(example);
  for (const role of ["explore", "apply", "review", "research"] as const)
    assert.doesNotThrow(() =>
      capabilityRequirements(role, config.default_workflow, config.workers?.[role]),
    );
});

test("cold native registry activation is awaited without creating a session", async () => {
  const { awaitWorkerPlugin } = await import("../../src/opencode/worker-environment.ts");
  const { Plugin } = await import("@opencode/schema/plugin");
  let polls = 0;
  const inventory = Effect.sync(() =>
    ++polls < 2
      ? []
      : [
          {
            id: Plugin.ID.make("abracode"),
            state: { status: "active" as const },
            source: { type: "builtin" as const },
          },
        ],
  );
  await run(awaitWorkerPlugin(inventory, 3, 0));
  assert.equal(polls, 2);
  await assert.rejects(
    run(awaitWorkerPlugin(Effect.succeed([]), 1, 0)),
    /activation has not settled/,
  );
});

test("browser prerequisites are optional unless explicitly required, without dropping development shell requirements", async () => {
  for (const role of ["explore", "apply", "review", "research"] as const) {
    const defaults = [
      ...engineeringSkillIds(role, "lightweight-fix"),
      ...(role === "review" ? [Skill.ID.make("abra-open-code-review-delegate")] : []),
    ].map((id) => ({
      id,
      name: Skill.Name.make(id),
      path: Id.AbsolutePath.make(`/installed/${id}.md`),
      content: "Offline guidance",
    }));
    const ordinary = await run(resolveSkills(role, "lightweight-fix", {}, defaults, "/foreign"));
    assert.deepEqual(
      ordinary.skills.map((s) => s.id),
      defaults.map((s) => s.id),
    );
    const withoutShell = ordinary.tools
      .flatMap((g) => g.any_of)
      .filter((n) => n !== "shell" && n !== "bash");
    const missingOrdinary = missingTools(ordinary.tools, withoutShell);
    assert.equal(missingOrdinary.length, role === "apply" ? 1 : 0);
    const required = { required_skills: [Skill.ID.make("abra-browser")] };
    await assert.rejects(
      run(resolveSkills(role, "lightweight-fix", required, defaults, "/foreign")),
      /abra-browser.*required_skills/,
    );
    const { tools, skills } = await run(
      resolveSkills(
        role,
        "lightweight-fix",
        required,
        [
          ...defaults,
          {
            id: Skill.ID.make("abra-browser"),
            name: Skill.Name.make("abra-browser"),
            path: Id.AbsolutePath.make("/central/browser/SKILL.md"),
            content: "Browse",
          },
        ],
        "/foreign",
      ),
    );
    assert.deepEqual(
      skills.map((s) => s.id),
      [...defaults.map((s) => s.id), "abra-browser"],
    );
    const missing = missingTools(
      tools,
      tools.flatMap((g) => g.any_of).filter((n) => n !== "shell" && n !== "bash"),
    );
    assert.ok(missing.some((g) => g.any_of.includes(Id.ToolName.make("shell"))));
  }
});
