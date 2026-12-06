import { axFixtureEnvironment, axFixtureTask } from "../helpers/ax-fixture.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "vite-plus/test";
import { Effect } from "effect";
import type { OpenCodeClient } from "@opencode/client/effect";
import * as Id from "@abracode/contracts/identities";
import { CrewError } from "../../src/domain.ts";
import { CodingWorkspace } from "../../src/sandbox/coding-workspace.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { run } from "../effects.ts";
import { scopeIdentity } from "../../src/work/scope.ts";
import type { Route } from "../../src/sandbox/assignments.ts";

test("old actor inventories cannot admit broader shell access or validate a new report", async () => {
  const contract = { goal: "Investigate", acceptance: ["Explain"], constraints: [] };
  const f = await retainedExecution({
    object_directory: Id.AbsolutePath.make("/fixture/objects"),
    target_branch: Id.BranchName.make("main"),
    plan_fingerprint: Id.Fingerprint.make("a".repeat(64)),
    workflow_policy: "research-only",
    scope: { schema_version: 1, revision: 1, contract, fingerprint: scopeIdentity(1, contract) },
    active_role: "research",
    current_phase: "researching",
    research_session_id: Id.SessionId.make("ses_research"),
    prompt_id: Id.MessageId.make("msg_research"),
    base_commit: Id.Commit.make("a".repeat(40)),
  });
  const route: Route = {
    name: "old-worker",
    profile_uid: Id.AxProfileUid.make(randomUUID()),
    ax: axFixtureTask().ax,
    environment: axFixtureEnvironment,
    assignment: {
      browser_layout: "external-v1" as const,
      actor_uid: Id.ActorUid.make(randomUUID()),
      role: "research" as const,
      session_id: f.execution.research_session_id!,
      prompt_id: f.execution.prompt_id!,
      issue_id: f.execution.issue_id,
      generation: 0,
      execution_id: f.execution.execution_id,
    },
  };
  const e = await run(
    f.records.commitOwned(f.execution, { sandbox_actor: { current: route, earlier: [] } }),
  );
  const empty = { list: () => Effect.succeed({ data: [] }) };
  const client = {
    agent: empty,
    model: empty,
    skill: empty,
    rpc: () => ({
      inventory: () => Effect.succeed({ tools: [] }),
      workspace: () => Effect.succeed({ tree: "a".repeat(40) }),
    }),
  } as unknown as OpenCodeClient;
  const workspace = new CodingWorkspace(
    f.records,
    {
      route: () => Effect.succeed(route),
      withClient: (
        _route: unknown,
        use: (c: OpenCodeClient) => Effect.Effect<unknown, CrewError>,
      ) => use(client),
    } as never,
    {} as never,
  );
  await assert.rejects(
    run(workspace.inventory(e)),
    /worker image lacks current source\/index validation/,
  );
  await assert.rejects(run(workspace.assertClean(e)), /cannot validate its index/);
});
