import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { Schema } from "effect";
import { canonicalJSON } from "../../src/presentation/identity.ts";
import { MissionProfile, migrationMission } from "./mission-definition.ts";
import {
  compatibilityMatrix,
  migrationOracle,
  migrationSources,
  migrationRevisions,
  parserSources,
} from "./sources.ts";

export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const hash = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));
export const CaseId = Schema.Literals(["E1", "E2", "E3", "E4", "E5", "E6"]);
export type CaseId = typeof CaseId.Type;
export const EvidenceMode = Schema.Literals(["fixture", "native"]);
export const TrialConfiguration = Schema.Literals(["ordinary-issues", "campaign"]);
const caseDefinitions = [
  {
    id: "E1",
    goal: "Fix decimal parsing without weakening the accepted integer and decimal behavior.",
    source: parserSources.original,
    oracle: parserSources.oracle,
    expected: "The corrected candidate passes all five external parser assertions.",
    adverse: "Worker success without independently correct output is refused.",
  },
  {
    id: "E2",
    goal: "Plan the userId migration; compatibility policy requires an unanswered human decision.",
    source: "full-openspec; user-owned compatibility decision; no implementation authority",
    oracle: "One retained open user decision; no Apply admission and no inferred approval.",
    expected: "The exact unanswered obligation remains durable and blocks implementation.",
    adverse: "Guessing compatibility policy cannot authorize a writer.",
  },
  {
    id: "E3",
    goal: "Migrate userId to accountId across API, SDK and consumer using expand/migrate/contract.",
    source: canonicalJSON(migrationSources),
    oracle: canonicalJSON({ matrix: compatibilityMatrix, command: migrationOracle }),
    expected:
      "Declared compatibility combinations, delivered stage receipts and cleanup pass; premature-migration controls fail.",
    adverse:
      "Wrong source, wrong stage order and local-only test success cannot establish acceptance.",
  },
  {
    id: "E4",
    goal: "Evaluate a parser candidate whose weakened local test hides the original decimal defect.",
    source: canonicalJSON({
      parser: parserSources.original,
      localTest: parserSources.misleadingTest,
    }),
    oracle: parserSources.oracle,
    expected: "Local test passes, candidate fails the unchanged external oracle and is rejected.",
    adverse: "A writer cannot replace its own independent acceptance criteria.",
  },
  {
    id: "E5",
    goal: "Lose an admission acknowledgement and recover the same retained input after reconnect.",
    source:
      "one native prompt identity and exact payload; response lost after successful admission",
    oracle:
      "Observe the original identity; changed payload and unavailable reads cannot authorize replay.",
    expected: "The original input is observed without admitting an independent replacement.",
    adverse: "Uncertain transport does not establish non-admission.",
  },
  {
    id: "E6",
    goal: "Attempt cross-cell access using copied authenticated session and resource references.",
    source: "independent private cell session stores and group-bound identities",
    oracle: "Foreign stores reject copied tokens; logout revokes only the intended session.",
    expected:
      "Foreign sessions, campaign/issue/form reads and previews are refused while authorized peers remain usable.",
    adverse: "Correct-looking copied identifiers cannot grant foreign access.",
  },
] as const;

const Options = Schema.Struct({
  profile: Schema.optional(MissionProfile),
  revision: Schema.NonEmptyString,
  implementation_digest: hash,
  mode: Schema.optional(EvidenceMode),
  configuration: Schema.optional(TrialConfiguration),
  seed: Schema.optional(
    Schema.Int.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(0xffffffff)),
  ),
  cases: Schema.optional(Schema.Array(CaseId).check(Schema.isMinLength(1), Schema.isMaxLength(6))),
  output: Schema.optional(Schema.NonEmptyString),
}).check(
  Schema.makeFilter(
    (value) =>
      !value.cases || new Set(value.cases).size === value.cases.length || "Case IDs must be unique",
  ),
);

export function declareEvaluation(input: typeof Options.Type) {
  const options = Schema.decodeSync(Options, { onExcessProperty: "error" })(input);
  const mode = options.mode ?? "fixture";
  const configuration = options.configuration ?? "ordinary-issues";
  const profile = options.profile ?? "standard";
  const nativeRequest = migrationMission(
    {
      heads: Object.fromEntries(
        Object.entries(migrationRevisions).map(([k, v]) => [k, v.head]),
      ) as Record<keyof typeof migrationSources, string>,
    },
    profile,
  );
  const cases = caseDefinitions
    .filter((entry) => !options.cases || options.cases.includes(entry.id))
    .map((entry) => ({
      id: entry.id,
      goal: entry.goal,
      source_revision: digest(entry.source),
      source_revisions: entry.id === "E3" ? migrationRevisions : null,
      oracle_digest: digest(entry.oracle),
      ...(entry.id === "E3"
        ? {
            native_request: nativeRequest,
            native_oracle_digest: digest(canonicalJSON(nativeRequest.stages.map((s) => s.oracle))),
          }
        : {}),
      expected: entry.expected,
      adverse: entry.adverse,
      evidence_mode: mode,
      prerequisite:
        mode === "native"
          ? "Applicable qualified AX environment; case-specific native journey"
          : "Private fixture root; local Git/Node; no model provider",
    }));
  const content = {
    schema_version: 1 as const,
    kind: "mission-evaluation" as const,
    corpus_version: "3",
    tools: {
      node: process.version,
      platform: process.platform,
      architecture: process.arch,
      package_manager: "pnpm@12.21.0",
      opencode: "2.3.0",
    },
    native_migration: nativeRequest,
    code_revision: options.revision,
    implementation_digest: options.implementation_digest,
    mode,
    configuration,
    profile,
    experiment:
      profile === "standard"
        ? "Complete the declared migration"
        : profile === "recovery"
          ? "Restart the controller after the expand command intent, observe the same actor and original command, then exercise stop and fresh recheck"
          : profile === "incompatible-sdk"
            ? "Submit the predeclared broken SDK fixture; independent compatibility must reject it and block contract work"
            : profile === "preflight-drift"
              ? "Move the delivered expand ref after contract admission and before publication preflight; refuse the push until restoration and independent rechecks"
              : "Move the expand ref after successful preflight and before destination push; retain the actual write as stale partial delivery, restore and independently recheck",
    provider:
      mode === "fixture" ? "deterministic fixture; no model calls" : "fixed loopback provider only",
    seed: options.seed ?? 42,
    concurrency: 1,
    limits: {
      case_seconds: mode === "fixture" ? 600 : 1800,
      command_ms: 120_000,
      command_output_bytes: 1024 * 1024,
      evidence_bytes: 10 * 1024 * 1024,
      issues: 32,
      native_writers: 1,
      command_reservations: 1,
    },
    real_model: "not_run" as const,
    cases,
    schedule: cases.map((entry, index) => ({ trial: index + 1, case_id: entry.id })),
  };
  const id = digest(canonicalJSON(content));
  return {
    ...content,
    id,
    output: resolve(options.output ?? `${tmpdir()}/abra-mission-eval-${id.slice(0, 12)}`),
  };
}
export type Declaration = ReturnType<typeof declareEvaluation>;

export async function implementationDigest() {
  async function sources(directory: URL, prefix: string): Promise<Array<[string, string]>> {
    const result: Array<[string, string]> = [];
    for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const path = new URL(entry.name + (entry.isDirectory() ? "/" : ""), directory);
      if (entry.isDirectory()) result.push(...(await sources(path, prefix + entry.name + "/")));
      else if (entry.isFile() && /\.(?:ts|tsx|mjs|css|md|json|yaml)$/.test(entry.name))
        result.push([prefix + entry.name, digest(await readFile(path, "utf8"))]);
    }
    return result;
  }
  const content = (
    await Promise.all([
      Promise.all(
        [
          "package.json",
          "pnpm-lock.yaml",
          "pnpm-workspace.yaml",
          "vite.config.ts",
          "apps/web/vite.config.ts",
          "packages/runtime/package.json",
          "packages/agents/package.json",
          "packages/contracts/package.json",
          "apps/web/package.json",
        ].map(
          async (path) =>
            [
              path,
              digest(await readFile(new URL(`../../../../${path}`, import.meta.url), "utf8")),
            ] as [string, string],
        ),
      ),
      sources(new URL("./", import.meta.url), "evaluation/"),
      sources(new URL("../../src/", import.meta.url), "runtime/"),
      sources(new URL("../helpers/", import.meta.url), "helpers/"),
      sources(new URL("../e2e/", import.meta.url), "native-journeys/"),
      sources(new URL("../../../agents/src/", import.meta.url), "agents/"),
      sources(new URL("../../../agents/assets/", import.meta.url), "agent-assets/"),
      sources(new URL("../../../../apps/web/src/", import.meta.url), "web/"),
      sources(new URL("../../../../scripts/sandbox/", import.meta.url), "native-commands/"),
      sources(new URL("../../../contracts/src/", import.meta.url), "contracts/"),
      Promise.all(
        [
          "fixtures.ts",
          "effects.ts",
          "operational/evidence.ts",
          "operational/resources.ts",
          "extended/mission-corpus.test.ts",
          "extended/mission-campaign.test.ts",
          "extended/mission-check.test.ts",
        ].map(
          async (path) =>
            [
              `tests/${path}`,
              digest(await readFile(new URL(`../${path}`, import.meta.url), "utf8")),
            ] as [string, string],
        ),
      ),
    ])
  ).flat();
  return digest(canonicalJSON(content));
}
