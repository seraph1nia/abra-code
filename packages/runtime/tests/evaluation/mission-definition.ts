import { Schema } from "effect";
import { CampaignInputSchema } from "../../src/work/campaign.ts";
import type { MigrationFixture } from "./migration.ts";
export const MissionProfile = Schema.Literals([
  "standard",
  "recovery",
  "incompatible-sdk",
  "preflight-drift",
  "postflight-drift",
]);
export type MissionProfile = typeof MissionProfile.Type;

/** Shared literal work and oracle for ordinary coordination and the campaign. */
export function migrationMission(
  fixture: Pick<MigrationFixture, "heads">,
  profile: MissionProfile = "standard",
) {
  const task = (
    key: string,
    repository_id: string,
    version: string,
    dependencies: string[] = [],
  ) => ({
    client_key: key,
    repository_id,
    title: `Deliver ${version}`,
    description: `Migrate the frozen account identity contract. mission-fixture-version:${version}. Change only index.mjs. External compatibility and retained source preservation decide acceptance.${profile === "incompatible-sdk" && version === "S1" ? " controlled-negative-submission: expose a deliberately broken SDK alias for independent compatibility rejection." : ""}`,
    workflow_policy: "lightweight-fix",
    scope: {
      goal: `Deliver ${version} account identity behavior`,
      acceptance: [
        `Implement the frozen ${version} contract in index.mjs; preserve all declared compatibility combinations`,
      ],
      constraints: ["Change index.mjs only; do not weaken the external oracle"],
    },
    dispatch: {
      apply: { model: { providerID: "fixture", id: "native" } },
      review: { model: { providerID: "fixture", id: "native" } },
    },
    dependencies: dependencies.map((client_key) => ({ type: "local", client_key })),
  });
  const oracle = {
    files: [
      {
        path: "oracle/check.mjs",
        content: [
          "import assert from 'node:assert/strict';",
          "import {readFile} from 'node:fs/promises';",
          "import {pathToFileURL} from 'node:url';",
          "import {resolve} from 'node:path';",
          "const manifest=JSON.parse(await readFile('manifest.json','utf8'));",
          ...(profile === "recovery"
            ? [
                "const {appendFile}=await import('node:fs/promises'); await appendFile('/tmp/abra-mission-command-count','x');",
                "await new Promise(resolve=>setTimeout(resolve,12000));",
              ]
            : []),
          "for(const c of manifest.cases){",
          "const load=async(id)=>import(pathToFileURL(resolve(c.repositories.find(r=>r.repository_id===id).path,'index.mjs')).href);",
          "const {account}=await load('api'),{normalize}=await load('sdk'),{render}=await load('consumer');",
          "const raw=account(); assert.equal(render(normalize(raw)),'account:fixture-42');",
          "if(manifest.stage==='expand')assert.equal(raw.userId,raw.accountId);",
          "if(manifest.stage==='contract')assert.equal('userId' in raw,false);",
          "console.log(c.key+': compatible');}",
          ...(profile === "recovery"
            ? [
                "assert.equal(await readFile('/tmp/abra-mission-command-count','utf8'),'x'); console.log('Exactly one command execution');",
              ]
            : []),
          "",
        ].join("\n"),
      },
    ],
    commands: [
      {
        argv: ["node", "oracle/check.mjs"],
        deadline_ms: profile === "recovery" ? 30000 : 10000,
        max_output_bytes: 32768,
      },
    ],
  };
  const combination = (key: string, api: string, sdk: string, consumer: string) => ({
    key,
    sources: { api, sdk, consumer },
  });
  return Schema.decodeUnknownSync(CampaignInputSchema)({
    request_id: "account-id-migration",
    goal: "Expand API identity, migrate SDK and consumer, then remove the legacy API field",
    acceptance: [
      "All seven positive compatibility combinations pass",
      "Both deliberately incompatible controls fail",
      "Separate issue authorization, verification, Review, delivery and confirmed retirement",
      "The later API contract issue starts from exact delivered A1",
    ],
    repositories: [
      { repository_id: "api", head: fixture.heads.A0, ref: "refs/heads/main" },
      { repository_id: "sdk", head: fixture.heads.S0, ref: "refs/heads/main" },
      { repository_id: "consumer", head: fixture.heads.C0, ref: "refs/heads/main" },
    ],
    tasks: [
      task("api-expand", "api", "A1"),
      task("sdk-migrate", "sdk", "S1", ["api-expand"]),
      task("consumer-migrate", "consumer", "C1", ["sdk-migrate"]),
      task("api-contract", "api", "A2", ["consumer-migrate"]),
    ],
    bases: {
      "api-expand": "initial",
      "sdk-migrate": "initial",
      "consumer-migrate": "initial",
      "api-contract": "migrate",
    },
    stages: [
      {
        key: "expand",
        members: ["api-expand"],
        outputs: { api: "api-expand" },
        combinations: [combination("legacy", "api-expand", "initial", "initial")],
        oracle,
      },
      {
        key: "migrate",
        members: ["sdk-migrate", "consumer-migrate"],
        outputs: { sdk: "sdk-migrate", consumer: "consumer-migrate" },
        combinations: [
          combination("legacy-consumer", "api-expand", "sdk-migrate", "initial"),
          combination("current", "api-expand", "sdk-migrate", "consumer-migrate"),
          combination("legacy-api", "initial", "sdk-migrate", "consumer-migrate"),
        ],
        oracle,
      },
      {
        key: "contract",
        members: ["api-contract"],
        outputs: { api: "api-contract" },
        combinations: [
          combination("current", "api-contract", "sdk-migrate", "consumer-migrate"),
          combination("legacy-consumer", "api-contract", "sdk-migrate", "initial"),
        ],
        oracle,
      },
    ],
  });
}
