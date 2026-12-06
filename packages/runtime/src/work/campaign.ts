import { Schema } from "effect";
import {
  CampaignId,
  Commit,
  Identifier,
  RepositoryId,
  RequestId,
  SafeRelativePath,
  IssueId,
  ContentHash,
} from "@abracode/contracts/identities";
import { CommandArgs } from "@abracode/contracts/primitives";
import { BatchTaskSchema, normalizeBatch } from "./batch.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import { sha256 } from "../digest.ts";
import { ensure, type Policy } from "../domain.ts";

const text = Schema.NonEmptyString.check(Schema.isMaxLength(8192));
const sources = Schema.Record(RepositoryId, Identifier);
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export const CampaignOracle = Schema.Struct({
  files: Schema.Array(
    Schema.Struct({
      path: SafeRelativePath,
      content: Schema.String.check(Schema.isMaxLength(262144)),
    }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(32)),
  commands: Schema.Array(
    Schema.Struct({
      argv: CommandArgs,
      deadline_ms: Schema.Int.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(120000)),
      max_output_bytes: Schema.Int.check(
        Schema.isGreaterThan(0),
        Schema.isLessThanOrEqualTo(1048576),
      ),
    }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(16)),
});
export const CampaignStage = Schema.Struct({
  key: Identifier,
  members: Schema.Array(Identifier).check(Schema.isMinLength(1), Schema.isMaxLength(32)),
  outputs: sources,
  combinations: Schema.Array(Schema.Struct({ key: Identifier, sources })).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(16),
  ),
  oracle: CampaignOracle,
});
export const CampaignInputSchema = Schema.Struct({
  request_id: RequestId,
  goal: text,
  acceptance: Schema.Array(text).check(Schema.isMinLength(1), Schema.isMaxLength(32)),
  repositories: Schema.Array(
    Schema.Struct({
      repository_id: RepositoryId,
      head: Commit,
      ref: Schema.NonEmptyString.check(
        Schema.isMaxLength(256),
        Schema.isPattern(
          /^refs\/heads\/(?!.*(?:\.\.|\/\/|\/\.|\.lock(?:\/|$)|\.(?:\/|$)|\/$))[a-zA-Z0-9][a-zA-Z0-9._/-]*$/,
        ),
      ),
    }),
  ).check(Schema.isMinLength(2), Schema.isMaxLength(3)),
  stages: Schema.Array(CampaignStage).check(Schema.isMinLength(1), Schema.isMaxLength(3)),
  tasks: Schema.Array(BatchTaskSchema).check(Schema.isMinLength(1), Schema.isMaxLength(32)),
  bases: Schema.Record(Identifier, Identifier),
});
export type CampaignInput = typeof CampaignInputSchema.Type;
export const CampaignIntakeResult = Schema.Struct({
  id: CampaignId,
  request_id: RequestId,
  goal: text,
  acceptance: Schema.Array(text),
  stages: Schema.Array(Schema.Struct({ key: Identifier, oracle_digest: ContentHash })),
  members: Schema.Array(
    Schema.Struct({ key: Identifier, stage_key: Identifier, issue_id: IssueId }),
  ),
});
export const campaignId = (request: RequestId) =>
  CampaignId.make("mission-" + sha256(request).slice(0, 40));
export const campaignBatchRequest = (request: RequestId) =>
  RequestId.make("campaign-" + sha256(request));
export const oracleDigest = (oracle: typeof CampaignOracle.Type) => sha256(canonicalJSON(oracle));

/** Freeze keyed definitions; stage order, argv and file bytes retain their meaning. */
export function normalizeCampaign(raw: unknown, defaultWorkflow: Policy = "full-openspec") {
  const input = Schema.decodeUnknownSync(CampaignInputSchema, {
    onExcessProperty: "error",
    reportInput: false,
  })(raw);
  ensure(
    Buffer.byteLength(canonicalJSON(input)) <= 4 * 1048576,
    "CAMPAIGN_LIMIT",
    "Campaign request exceeds 4 MiB",
  );
  ensure(
    input.goal.trim().length > 0 && input.acceptance.every((s) => s.trim().length > 0),
    "CAMPAIGN_SCOPE",
    "Mission goal and acceptance must contain text",
  );
  const distinct = (values: readonly string[], label: string) =>
    ensure(new Set(values).size === values.length, "CAMPAIGN_SCOPE", `${label} must be unique`);
  const repositories = input.repositories
    .slice()
    .sort((a, b) => compare(a.repository_id, b.repository_id));
  distinct(
    repositories.map((r) => r.repository_id),
    "Repositories",
  );
  distinct(
    input.stages.map((s) => s.key),
    "Stages",
  );
  distinct(
    input.tasks.map((t) => t.client_key),
    "Members",
  );
  ensure(
    !input.stages.some((s) => s.key === "initial") &&
      !input.tasks.some((t) => t.client_key === "initial"),
    "CAMPAIGN_SCOPE",
    "initial is reserved for the captured source checkpoint",
  );
  const repoIds = new Set(repositories.map((r) => r.repository_id));
  const tasks = normalizeBatch({
    request_id: campaignBatchRequest(input.request_id),
    tasks: input.tasks.map((task) => ({
      ...task,
      workflow_policy: task.workflow_policy ?? defaultWorkflow,
    })),
  }).tasks;
  const byKey = new Map(tasks.map((t) => [t.client_key, t]));
  const membership = new Map<string, number>();
  input.stages.forEach((stage, index) => {
    distinct(stage.members, "Stage members");
    for (const key of stage.members) {
      ensure(
        byKey.has(key) && !membership.has(key),
        "CAMPAIGN_SCOPE",
        "Every member must belong to exactly one stage",
      );
      membership.set(key, index);
    }
  });
  ensure(
    membership.size === tasks.length && Object.keys(input.bases).length === tasks.length,
    "CAMPAIGN_SCOPE",
    "Every member needs a stage and captured base checkpoint",
  );
  for (const task of tasks) {
    ensure(
      repoIds.has(task.repository_id),
      "CAMPAIGN_SCOPE",
      "Member repository is outside the campaign",
    );
    const stage = membership.get(task.client_key)!;
    const checkpoint = input.bases[task.client_key];
    const base = input.stages.findIndex((s) => s.key === checkpoint);
    ensure(
      checkpoint === "initial" || (base >= 0 && base < stage),
      "CAMPAIGN_SCOPE",
      "Member base must name an earlier checkpoint",
    );
    for (const dependency of task.dependencies)
      if (dependency.type === "local")
        ensure(
          membership.get(dependency.client_key)! <= stage,
          "CAMPAIGN_SCOPE",
          "A stage cannot depend on a future stage member",
        );
  }
  const stages = input.stages.map((stage, index) => {
    distinct(
      stage.combinations.map((c) => c.key),
      "Compatibility combinations",
    );
    const changed = new Set(stage.members.map((k) => byKey.get(k)!.repository_id));
    ensure(
      Object.keys(stage.outputs).length === changed.size,
      "CAMPAIGN_SCOPE",
      "Every changed repository needs one explicit delivered output",
    );
    for (const [repository, key] of Object.entries(stage.outputs))
      ensure(
        changed.has(RepositoryId.make(repository)) &&
          byKey.get(key)?.repository_id === repository &&
          membership.get(key) === index,
        "CAMPAIGN_SCOPE",
        "Stage output is not its repository's member",
      );
    for (const combination of stage.combinations) {
      ensure(
        Object.keys(combination.sources).length === repoIds.size,
        "CAMPAIGN_SCOPE",
        "Each compatibility vector must cover every repository",
      );
      for (const [repository, key] of Object.entries(combination.sources))
        ensure(
          repoIds.has(RepositoryId.make(repository)) &&
            (key === "initial" ||
              (byKey.get(key)?.repository_id === repository && membership.get(key)! <= index)),
          "CAMPAIGN_SCOPE",
          "Compatibility source is foreign or not yet delivered at this stage",
        );
    }
    distinct(
      stage.oracle.files.map((f) => f.path),
      "Oracle paths",
    );
    ensure(
      stage.oracle.files.every((f) => f.path.startsWith("oracle/")),
      "CAMPAIGN_SCOPE",
      "Independent oracle files belong below oracle/",
    );
    ensure(
      Buffer.byteLength(canonicalJSON(stage.oracle)) <= 1048576 &&
        stage.oracle.commands.reduce((n, c) => n + c.deadline_ms, 0) <= 600000,
      "CAMPAIGN_LIMIT",
      "Oracle exceeds its declared byte or duration budget",
    );
    return {
      ...stage,
      members: stage.members.slice().sort(),
      combinations: stage.combinations.slice().sort((a, b) => compare(a.key, b.key)),
      oracle: {
        ...stage.oracle,
        files: stage.oracle.files.slice().sort((a, b) => compare(a.path, b.path)),
      },
    };
  });
  return {
    ...input,
    goal: input.goal.trim(),
    acceptance: input.acceptance.map((s) => s.trim()),
    repositories,
    stages,
    tasks,
  };
}
export type NormalizedCampaign = ReturnType<typeof normalizeCampaign>;
