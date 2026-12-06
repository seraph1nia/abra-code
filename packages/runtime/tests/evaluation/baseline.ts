import assert from "node:assert/strict";
import * as Id from "@abracode/contracts/identities";
import { fixture } from "../fixtures.ts";
import { run } from "../effects.ts";
import type { TrialContext } from "./context.ts";
import type { MigrationFixture } from "./migration.ts";

/** Ordinary controller intake only: this receipt is not a native delivery claim. */
export async function intakeBaseline(context: TrialContext, migration: MigrationFixture) {
  const f = await run(fixture);
  context.own("controller fixture", f.root, () => run(f.close()));
  const sender = Id.SessionId.make("ses_supervisor");
  for (const repository of ["api", "sdk", "consumer"] as const)
    await run(
      f.onboarding.register({
        id: Id.RepositoryId.make(`eval-${repository}`),
        path: Id.AbsolutePath.make(migration.paths[repository]),
        target_branch: Id.BranchName.make("main"),
        verification: [[process.execPath, "--version"]],
      }),
    );
  const tasks = [
    {
      client_key: "expand-api",
      repository_id: Id.RepositoryId.make("eval-api"),
      title: "Expand API with accountId",
      description: "Preserve userId and add the equal accountId",
    },
    {
      client_key: "migrate-sdk",
      repository_id: Id.RepositoryId.make("eval-sdk"),
      title: "Accept both API fields",
      description: "Expose transitional aliases from the SDK",
      dependencies: [{ type: "local" as const, client_key: "expand-api" }],
    },
    {
      client_key: "migrate-consumer",
      repository_id: Id.RepositoryId.make("eval-consumer"),
      title: "Use accountId",
      description: "Migrate consumer to the SDK accountId",
      dependencies: [{ type: "local" as const, client_key: "migrate-sdk" }],
    },
    {
      client_key: "contract-api",
      repository_id: Id.RepositoryId.make("eval-api"),
      title: "Remove API userId",
      description: "Preserve the accepted accountId behavior",
      dependencies: [{ type: "local" as const, client_key: "migrate-consumer" }],
    },
  ];
  const request = { request_id: Id.RequestId.make("evaluation-ordinary-migration"), tasks };
  const first = await run(f.controller.admission.createWorkBatch(request, sender));
  const again = await run(
    f.controller.admission.createWorkBatch({ ...request, tasks: [...tasks].reverse() }, sender),
  );
  assert.deepEqual(
    again.tasks.map((entry) => entry.issue.id),
    first.tasks.map((entry) => entry.issue.id),
  );
  assert.equal(first.tasks.length, 4);
  const entries = first.tasks.map((entry) => ({
    key: entry.client_key,
    issue_id: entry.issue.id,
    repository_id: entry.issue.repository_id,
    dependencies: entry.issue.dependencies,
  }));
  assert.equal(f.runtime.creates, 0);
  assert.equal(f.runtime.prompts, 0);
  return {
    entries,
    operator_actions: [
      { action: "create ordinary work batch", scripted: true },
      { action: "retry identical batch in another order", scripted: true },
    ],
    native_assertions: "not_run",
    human_interventions: null,
    delivery: "not_run; intake baseline only",
    model_quality: "not_run",
  };
}
