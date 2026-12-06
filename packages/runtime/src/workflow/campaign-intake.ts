import { Effect } from "effect";
import { ContentHash, SessionId } from "@abracode/contracts/identities";
import { WorkflowError } from "../errors.ts";
import { tryDomainValue } from "../effect.ts";
import type { Config, CrewError } from "../domain.ts";
import type { Records } from "../storage/store.ts";
import type { WorkGraph } from "../work/graph.ts";
import type { Git } from "../git/repository.ts";
import type { WorkIntake, WorkInput } from "../work/intake.ts";
import { batchItemRequest } from "../work/batch.ts";
import {
  campaignBatchRequest,
  normalizeCampaign,
  oracleDigest,
  type CampaignInput,
} from "../work/campaign.ts";

/** Validates the whole mission before its one work-graph transaction. */
export class CampaignIntake {
  constructor(
    private c: {
      config: Config;
      records: Records;
      work: WorkGraph;
      git: Git;
      intake: WorkIntake;
      prepareReportReference: (input: WorkInput) => Effect.Effect<WorkInput, CrewError>;
    },
  ) {}
  create = Effect.fn("CampaignIntake.create")(
    { self: this },
    function* (input: CampaignInput, supervisor: SessionId) {
      if (this.c.config.mission_pilot !== true)
        return yield* new WorkflowError(
          "CAMPAIGN_DISABLED",
          "Explicit mission_pilot enablement is required",
        );
      if ((yield* this.c.records.supervisor) !== supervisor)
        return yield* new WorkflowError(
          "FORBIDDEN",
          "Campaign intake requires the current authorized Supervisor",
        );
      const definition = yield* tryDomainValue(() =>
        normalizeCampaign(input, this.c.config.default_workflow),
      );
      for (const source of definition.repositories) {
        const project = yield* this.c.records.project(source.repository_id);
        if (!project)
          return yield* new WorkflowError(
            "CAMPAIGN_SCOPE",
            "Campaign repository is unavailable in this controller",
          );
        yield* this.c.git.validate(project);
        yield* this.c.git.run(project.path, ["check-ref-format", source.ref]);
        yield* this.c.git.run(project.path, ["cat-file", "-e", source.head + "^{commit}"]);
      }
      const preparedTasks: Array<CampaignInput["tasks"][number]> = [];
      for (const task of definition.tasks) {
        const { client_key, dependencies, ...fields } = task;
        const prepared = yield* this.c.prepareReportReference({
          ...fields,
          request_id: batchItemRequest(campaignBatchRequest(definition.request_id), client_key),
          dependencies: dependencies.flatMap((d) => (d.type === "existing" ? [d.issue_id] : [])),
        });
        for (const dependency of prepared.dependencies ?? []) {
          const issue = yield* this.c.work.show(dependency);
          if (!(yield* this.c.records.project(issue.repository_id)))
            return yield* new WorkflowError(
              "CAMPAIGN_SCOPE",
              "Dependency is unavailable in this controller",
            );
        }
        const { request_id: _request, dependencies: existing, ...preparedFields } = prepared;
        preparedTasks.push({
          ...preparedFields,
          client_key,
          dependencies: [
            ...dependencies.filter((d) => d.type === "local"),
            ...(existing ?? []).map((issue_id) => ({ type: "existing" as const, issue_id })),
          ],
        });
      }
      return yield* this.c.records.withActiveIndex(() =>
        Effect.gen({ self: this }, function* () {
          const batch = yield* this.c.intake.prepareBatch(
            { request_id: campaignBatchRequest(definition.request_id), tasks: preparedTasks },
            supervisor,
          );
          const campaign = yield* this.c.work.campaigns.create({
            ...definition,
            tasks: batch.tasks,
          });
          return {
            id: campaign.id,
            request_id: campaign.definition.request_id,
            goal: campaign.definition.goal,
            acceptance: campaign.definition.acceptance,
            stages: campaign.definition.stages.map((stage) => ({
              key: stage.key,
              oracle_digest: ContentHash.make(oracleDigest(stage.oracle)),
            })),
            members: campaign.members.map(({ key, stage_key, issue_id }) => ({
              key,
              stage_key,
              issue_id,
            })),
          };
        }),
      );
    },
  );
}
