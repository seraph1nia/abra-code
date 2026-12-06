import { Schema } from "effect";
import { CampaignInputSchema } from "../../src/work/campaign.ts";

/** Small two-repository campaign for ownership/storage tests; native proof uses the migration corpus. */
export const campaignInput = (
  heads: { api: string; frontend: string } = { api: "a".repeat(40), frontend: "b".repeat(40) },
) =>
  Schema.decodeSync(CampaignInputSchema)({
    request_id: "campaign-example",
    goal: "Expand API and migrate its consumer",
    acceptance: ["Both delivered revisions pass the external consumer contract"],
    repositories: [
      { repository_id: "api", head: heads.api, ref: "refs/heads/main" },
      { repository_id: "frontend", head: heads.frontend, ref: "refs/heads/main" },
    ],
    tasks: [
      {
        client_key: "api-expand",
        repository_id: "api",
        title: "Expand API",
        description: "Add the accepted account field",
      },
      {
        client_key: "consumer",
        repository_id: "frontend",
        title: "Migrate consumer",
        description: "Consume the accepted field",
        dependencies: [{ type: "local", client_key: "api-expand" }],
      },
    ],
    bases: { "api-expand": "initial", consumer: "expand" },
    stages: [
      {
        key: "expand",
        members: ["api-expand"],
        outputs: { api: "api-expand" },
        combinations: [{ key: "legacy", sources: { api: "api-expand", frontend: "initial" } }],
        oracle: {
          files: [{ path: "oracle/check.mjs", content: "console.log('compatibility fixture');\n" }],
          commands: [
            { argv: ["node", "oracle/check.mjs"], deadline_ms: 5000, max_output_bytes: 32768 },
          ],
        },
      },
      {
        key: "migrate",
        members: ["consumer"],
        outputs: { frontend: "consumer" },
        combinations: [{ key: "current", sources: { api: "api-expand", frontend: "consumer" } }],
        oracle: {
          files: [{ path: "oracle/check.mjs", content: "console.log('compatibility fixture');\n" }],
          commands: [
            { argv: ["node", "oracle/check.mjs"], deadline_ms: 5000, max_output_bytes: 32768 },
          ],
        },
      },
    ],
  });
