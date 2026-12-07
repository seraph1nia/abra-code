import { Schema } from "effect";
import { BatchInputSchema } from "../../src/work/batch.ts";

/** Exact ordinary work declared for the native dependency journey. */
export const migrationBatch = Schema.decodeUnknownSync(BatchInputSchema)({
  request_id: "account-id-migration",
  tasks: (
    [
      ["api-expand", "api", "A1", []],
      ["consumer-migrate", "consumer", "C1", [{ type: "local", client_key: "api-expand" }]],
    ] as const
  ).map(([client_key, repository_id, version, dependencies]) => ({
    client_key,
    repository_id,
    title: `Deliver ${version}`,
    description: `Migrate the frozen account identity contract. mission-fixture-version:${version}. Change only index.mjs.`,
    workflow_policy: "lightweight-fix",
    scope: {
      goal: `Deliver ${version} account identity behavior`,
      acceptance: [`Implement the frozen ${version} contract in index.mjs`],
      constraints: ["Change index.mjs only"],
    },
    dispatch: {
      apply: { model: { providerID: "fixture", id: "native" } },
      review: { model: { providerID: "fixture", id: "native" } },
    },
    dependencies,
  })),
});
