import { sha256 } from "../digest.ts";
import { tryDomainValue } from "../effect.ts";
import { WorkGraphError } from "../errors.ts";
import { validateDispatch } from "../config/dispatch.ts";
import { type Config } from "../domain.ts";
import { batchItemRequest, type BatchInput } from "./batch.ts";
import { completeScope } from "./scope.ts";
import { codingPolicy } from "../config/policy.ts";
import { RequestId, SessionId } from "@abracode/contracts/identities";

import { Effect } from "effect";

import { type Records } from "../storage/store.ts";
import { type WorkGraph } from "./graph.ts";
import { normalizeIssue, type WorkInput } from "./model.ts";
export type { WorkInput } from "./model.ts";
export class WorkIntake {
  constructor(
    private work: WorkGraph,
    private records: Records,
    private defaultWorkflow: import("../domain.ts").Policy = "full-openspec",
    private config?: Config,
  ) {}

  validateProject = Effect.fn("WorkIntake.validateProject")(
    { self: this },
    function* (request: WorkInput) {
      const project = yield* this.records.project(request.repository_id);
      if (!project)
        return yield* new WorkGraphError(
          "PROJECT_MISSING",
          "Register the repository before creating work",
        );
      yield* tryDomainValue(validateDispatch, this.config ?? {}, request.dispatch);
      yield* tryDomainValue(
        codingPolicy,
        project,
        request.workflow_policy ?? this.defaultWorkflow,
        request.quality_profile,
      );
    },
  );
  prepareIntake = Effect.fn("WorkIntake.prepareIntake")(
    { self: this },
    function* (input: WorkInput, supervisor: SessionId) {
      const request = yield* tryDomainValue(normalizeIssue, {
        ...input,
        workflow_policy: input.workflow_policy ?? this.defaultWorkflow,
        priority: input.priority ?? 2,
        dependencies: input.dependencies ?? [],
        request_id: input.request_id ?? RequestId.make("implicit"),
      });
      if (input.request_id === undefined) {
        const { request_id: _id, ...fields } = request;
        request.request_id = RequestId.make(sha256(JSON.stringify([supervisor, fields])));
      }
      yield* this.validateProject(request);
      return request;
    },
  );
  prepareBatch = Effect.fn("WorkIntake.prepareBatch")(
    { self: this },
    function* (input: BatchInput, supervisor: SessionId) {
      const batch = {
        ...input,
        tasks: input.tasks.map((task) => ({
          ...task,
          workflow_policy: task.workflow_policy ?? this.defaultWorkflow,
        })),
      };
      for (const task of batch.tasks) {
        const { client_key, dependencies, ...fields } = task;
        const request = yield* this.prepareIntake(
          {
            ...fields,
            request_id: batchItemRequest(batch.request_id, client_key),
            dependencies: (dependencies ?? []).flatMap((d) =>
              d.type === "existing" ? [d.issue_id] : [],
            ),
          },
          supervisor,
        );
        if (request.workflow_policy !== "full-openspec" && !completeScope(request.scope))
          return yield* new WorkGraphError(
            "SCOPE_REQUIRED",
            `Batch task ${client_key} requires a complete goal, acceptance and constraints contract`,
          );
      }
      return batch;
    },
  );
  createBatch = Effect.fn("WorkIntake.createBatch")(
    { self: this },
    function* (input: BatchInput, supervisor: SessionId) {
      return yield* this.work.createBatch(yield* this.prepareBatch(input, supervisor));
    },
  );
}
