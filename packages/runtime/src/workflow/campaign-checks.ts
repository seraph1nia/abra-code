import { Cause, Clock, Effect, Schedule, Result } from "effect";
import { join } from "node:path";
import {
  AbsolutePath,
  ContentHash,
  type CampaignId,
  type OperationId,
  type RequestId,
  type SessionId,
  timestamp,
} from "@abracode/contracts/identities";
import {
  campaignCheckChannel,
  type CampaignCheckIdentity,
} from "@abracode/contracts/workflow/campaign-check";
import { sourceBundle } from "@abracode/agents/git-transfer";
import { type Config, type CrewError, ensure } from "../domain.ts";
import { WorkflowError } from "../errors.ts";
import type { Records } from "../storage/store.ts";
import type { WorkGraph } from "../work/graph.ts";
import type { Git } from "../git/repository.ts";
import type { Operations } from "./operations.ts";
import type { CampaignObservations } from "./campaign-observations.ts";
import {
  campaignTaskIdentity,
  type CampaignCheckRecord,
  type CampaignCheckRequest,
} from "../work/campaign-check.ts";
import { Ax } from "../sandbox/ax.ts";
import { SandboxAccess } from "../sandbox/access.ts";
import { actorName, sandboxIO } from "../sandbox/task.ts";
import { actorLocation } from "../sandbox/workspace.ts";
import { nativeDomain } from "../opencode/native-call.ts";
import { tryDomainValue } from "../effect.ts";
import { buildCampaignComposite } from "../sandbox/campaign-composite.ts";
import { canonicalJSON } from "../presentation/identity.ts";
import { sha256 } from "../digest.ts";
import { consumesRetained } from "./capacity.ts";

/** Durable command custody, driven by the existing operation scope and reconciliation loop. */
export class CampaignChecks {
  constructor(
    private c: {
      config: Config;
      records: Records;
      work: WorkGraph;
      git: Git;
      operations: Operations;
      observations: CampaignObservations;
      access: SandboxAccess;
    },
  ) {}
  private get checks() {
    return this.c.work.campaignChecks;
  }
  command = Effect.fn("CampaignChecks.command")(
    { self: this },
    function* (input: typeof CampaignCheckRequest.Type, sender: SessionId) {
      const check = yield* input.action === "start"
        ? this.start(input.campaign_id, input.stage, input.request_id, sender)
        : input.action === "stop"
          ? this.stop(input.operation_id, sender)
          : this.status(input.operation_id, sender);
      const accepted = yield* this.checks.accepted(check.campaign_id, check.stage_key);
      return {
        operation_id: check.operation_id,
        campaign_id: check.campaign_id,
        stage: check.stage_key,
        generation: check.generation,
        input_hash: check.input_hash,
        state: check.custody.state,
        stop_requested: check.custody.stop_requested === true,
        accepted: accepted?.operation_id === check.operation_id,
        error: check.custody.error,
        commands: (check.result?.results ?? []).map((r) => ({
          exit: r.exit,
          timed_out: r.timed_out,
          overflow: r.overflow,
          mutated: r.mutated,
        })),
      };
    },
  );
  private authorize = Effect.fn("CampaignChecks.authorize")(
    { self: this },
    function* (sender: SessionId) {
      ensure(
        (yield* this.c.records.supervisor) === sender,
        "FORBIDDEN",
        "Campaign checks require the current Supervisor",
      );
    },
  );
  start = Effect.fn("CampaignChecks.start")(
    { self: this },
    function* (id: CampaignId, stage: string, request: RequestId, sender: SessionId) {
      yield* this.authorize(sender);
      ensure(
        this.c.config.mission_pilot === true,
        "CAMPAIGN_DISABLED",
        "Campaign check admission is disabled",
      );
      const campaign = yield* this.c.work.campaigns.get(id);
      const index = campaign.definition.stages.findIndex((s) => s.key === stage);
      const input = yield* this.c.observations.input(campaign, index);
      const environments = yield* Effect.forEach(campaign.definition.repositories, (r) =>
        this.c.records.project(r.repository_id),
      );
      const environment = environments[0]?.coding_execution;
      ensure(
        environment &&
          environments.every(
            (p) => canonicalJSON(p?.coding_execution) === canonicalJSON(environment),
          ),
        "CAMPAIGN_CHECK_ENVIRONMENT",
        "All campaign repositories must use one qualified AX installation",
      );
      const check = yield* this.c.records.withActiveIndex(() =>
        this.checks.prepare(id, stage, request, input, environment, (operation) =>
          AbsolutePath.make(join(this.c.config.home, ".abracode/campaigns", operation + ".git")),
        ),
      );
      yield* this.launch(check.operation_id);
      return check;
    },
  );
  status = (operation: OperationId, sender: SessionId) =>
    this.authorize(sender).pipe(Effect.andThen(this.checks.get(operation)));
  stop = Effect.fn("CampaignChecks.stop")(
    { self: this },
    function* (operation: OperationId, sender: SessionId) {
      yield* this.authorize(sender);
      const check = yield* this.checks.requestStop(operation);
      if (check.custody.state !== "retired") yield* this.launch(operation);
      return check;
    },
  );
  private launch = (id: OperationId) => this.c.operations.launchCheck(id, () => this.run(id));
  reconcile = () =>
    Effect.gen({ self: this }, function* () {
      const marker = yield* this.c.records.campaignCommandReservation;
      const ids = yield* this.checks.pending();
      if (marker) ids.push(marker.operation_id);
      yield* Effect.forEach(new Set(ids), this.launch, { discard: true });
    });
  private reservation(check: CampaignCheckRecord) {
    return {
      kind: "campaign-check" as const,
      operation_id: check.operation_id,
      campaign_id: check.campaign_id,
      input_hash: check.input_hash,
      name: actorName(campaignTaskIdentity(check)),
      repositories: check.input.vector.map((s) => s.repository_id),
    };
  }
  private reserve = (check: CampaignCheckRecord) =>
    this.c.records.withActiveIndex(() =>
      Effect.gen({ self: this }, function* () {
        const current = yield* this.c.records.campaignCommandReservation;
        if (current) {
          ensure(
            canonicalJSON(current) === canonicalJSON(this.reservation(check)),
            "CAMPAIGN_CHECK_BUSY",
            "Another command operation retains capacity",
          );
          return;
        }
        const scan = yield* this.c.records.capacityRecords();
        ensure(
          !scan.diagnostics.length,
          "CAPACITY_UNKNOWN",
          "Cannot verify command capacity while retained records are unreadable",
        );
        const all = [...scan.executions, ...scan.setups];
        ensure(
          !all.some((e) => e.verifier_custody && e.verifier_custody.state !== "retired"),
          "CAMPAIGN_CHECK_BUSY",
          "An ordinary verifier retains command custody",
        );
        const retained = all.filter(consumesRetained);
        ensure(
          retained.length < this.c.config.max_executions,
          "CAMPAIGN_CHECK_CAPACITY",
          "Global execution capacity is occupied",
        );
        for (const repo of check.input.vector) {
          const p = yield* this.c.records.project(repo.repository_id);
          ensure(
            p && retained.filter((e) => e.repository_id === p.id).length < p.max_executions,
            "CAMPAIGN_CHECK_CAPACITY",
            "Repository execution capacity is occupied",
          );
        }
        yield* this.c.records.reserveCampaignCommand(this.reservation(check));
      }),
    );
  private fresh = Effect.fn("CampaignChecks.fresh")(
    { self: this },
    function* (check: CampaignCheckRecord) {
      const campaign = yield* this.c.work.campaigns.get(check.campaign_id);
      const input = yield* this.c.observations.input(
        campaign,
        campaign.definition.stages.findIndex((s) => s.key === check.stage_key),
      );
      const hash = ContentHash.make(sha256(canonicalJSON(input)));
      ensure(
        hash === check.input_hash,
        "CAMPAIGN_STALE",
        "Compatibility inputs changed during this operation",
      );
      return hash;
    },
    (effect, check) =>
      effect.pipe(Effect.tapError((error) => this.checks.reject(check, error.code))),
  );
  private retire = Effect.fn("CampaignChecks.retire")(
    { self: this },
    function* (check: CampaignCheckRecord, tasks: Ax) {
      if (check.custody.actor)
        yield* sandboxIO((signal) =>
          tasks.retire(check.custody.actor!, { signal, timeout: 90000 }),
        );
      else
        ensure(
          check.custody.state === "prepared",
          "CAMPAIGN_CHECK_UNCERTAIN",
          "Native creation remains uncertain; preserve the reservation",
        );
      check = yield* this.checks.update(check, () => ({ custody: { state: "retired" } }));
      if (check.custody.composite)
        yield* this.c.records.releaseCampaignCommand(this.reservation(check));
      return check;
    },
  );
  private run = Effect.fn("CampaignChecks.run")(
    { self: this },
    function* (operation: OperationId) {
      let check = yield* this.checks.get(operation);
      if (check.custody.state === "retired") {
        if (check.custody.composite)
          yield* this.c.records.releaseCampaignCommand(this.reservation(check));
        if (check.result && !check.custody.error && !check.custody.stop_requested)
          yield* this.checks.accept(check, yield* this.fresh(check));
        return;
      }
      const tasks = yield* tryDomainValue(() => new Ax(check.custody.environment, this.c.access));
      if (
        (check.custody.stop_requested || check.custody.invalidated) &&
        check.custody.state === "prepared"
      ) {
        yield* this.retire(check, tasks);
        return;
      }
      if (check.custody.state === "prepared") {
        if (this.c.config.mission_pilot !== true) return;
        yield* this.fresh(check);
        const campaign = yield* this.c.work.campaigns.get(check.campaign_id);
        const composite = yield* buildCampaignComposite(
          this.c.git,
          this.c.records,
          campaign,
          check,
        );
        check = yield* this.checks.update(check, () => ({ custody: { composite } }));
        yield* this.reserve(check);
        // Capture intent and the native receipt before honoring interruption.
        check = yield* Effect.uninterruptible(
          Effect.gen({ self: this }, function* () {
            check = yield* this.checks.update(check, () => ({
              custody: { state: "provisioning" },
            }));
            const actor = yield* sandboxIO((signal) =>
              tasks.provision(campaignTaskIdentity(check), {}, "commands", undefined, { signal }),
            );
            return yield* this.checks.update(check, () => ({
              custody: { state: "active", actor },
            }));
          }),
        );
      } else {
        yield* this.reserve(check);
        if (!check.custody.actor) {
          // A missing retained create reply is resolved by observation, never by creating again.
          const observed = yield* sandboxIO((signal) =>
            tasks.observeProvision(campaignTaskIdentity(check), {}, "commands", undefined, {
              signal,
            }),
          ).pipe(Effect.result);
          if (observed._tag === "Failure") {
            if (
              (check.custody.stop_requested || check.custody.invalidated) &&
              observed.failure.code === "AX_NOT_FOUND"
            ) {
              check = yield* this.checks.update(check, () => ({ custody: { state: "retired" } }));
              yield* this.c.records.releaseCampaignCommand(this.reservation(check));
              return;
            }
            return yield* observed.failure;
          }
          const actor = observed.success;
          check = yield* this.checks.update(check, () => ({ custody: { state: "active", actor } }));
        }
      }
      check = yield* this.checks.get(operation);
      if (check.custody.stop_requested || check.custody.invalidated) {
        yield* this.retire(check, tasks);
        return;
      }
      const actor = check.custody.actor!;
      const identity: CampaignCheckIdentity = {
        ...campaignTaskIdentity(check),
        actor_uid: actor.uid,
      };
      const options = { location: actorLocation };
      yield* sandboxIO((signal) => tasks.resume(actor, { signal }));
      if (
        check.result?.results.some((r) => r.exit !== 0 || r.mutated || r.timed_out || r.overflow)
      ) {
        check = yield* this.checks.update(check, () => ({
          custody: { error: "CAMPAIGN_CHECK_FAILED" },
        }));
        yield* this.retire(check, tasks);
        return;
      }
      check = yield* this.checks.update(check, () => ({ custody: { error: undefined } }));
      yield* tasks
        .withClient(actor, (c) => nativeDomain(c.rpc(campaignCheckChannel)).bind(identity, options))
        .pipe(Effect.retry({ times: 20, schedule: Schedule.spaced("500 millis") }));
      if (check.custody.command_index === undefined) {
        const data = yield* sandboxIO(() =>
          sourceBundle(check.custody.composite!.directory, check.custody.composite!.head),
        );
        yield* tasks.withClient(actor, (c) =>
          nativeDomain(c.rpc(campaignCheckChannel)).source({ identity, data }, options),
        );
      }
      const campaign = yield* this.c.work.campaigns.get(check.campaign_id);
      const commands = campaign.definition.stages.find((s) => s.key === check.stage_key)!.oracle
        .commands;
      for (let index = check.result?.results.length ?? 0; index < commands.length; index++) {
        yield* this.fresh(check);
        check = yield* this.checks.get(operation);
        if (check.custody.stop_requested) {
          yield* this.retire(check, tasks);
          return;
        }
        const started =
          check.custody.command_index === index
            ? check.custody.command_started_at!
            : yield* Clock.currentTimeMillis;
        check = yield* this.checks.update(check, () => ({
          custody: { command_index: index, command_started_at: started, error: undefined },
        }));
        const command = commands[index]!;
        while (true) {
          const current = yield* this.checks.get(operation);
          if (current.custody.stop_requested) {
            yield* this.retire(current, tasks);
            return;
          }
          const receipt = yield* tasks
            .withClient(actor, (c) =>
              nativeDomain(c.rpc(campaignCheckChannel)).check(
                { identity, head: identity.head, index, ...command },
                options,
              ),
            )
            .pipe(
              Effect.timeoutOrElse({
                duration: "6 seconds",
                orElse: () =>
                  Effect.fail(
                    new WorkflowError(
                      "CAMPAIGN_CHECK_UNCERTAIN",
                      "Native command observation timed out; preserve the original operation",
                    ),
                  ),
              }),
            );
          ensure(
            receipt.state !== "uncertain",
            "CAMPAIGN_CHECK_UNCERTAIN",
            "The original command result is uncertain; preserve custody",
          );
          if (receipt.state === "complete") {
            const at = yield* timestamp;
            check = yield* this.checks.update(check, () => ({
              result: {
                head: identity.head,
                actor,
                results: [...(check.result?.results ?? []), receipt.result],
                at,
              },
            }));
            break;
          }
          ensure(
            (yield* Clock.currentTimeMillis) < started + command.deadline_ms + 30000,
            "CAMPAIGN_CHECK_UNCERTAIN",
            "Command confirmation exceeded its deadline; stop or inspect this original operation",
          );
          yield* Effect.sleep("200 millis");
        }
        const result = check.result!.results[index]!;
        if (result.exit !== 0 || result.mutated || result.timed_out || result.overflow) {
          check = yield* this.checks.update(check, () => ({
            custody: { error: "CAMPAIGN_CHECK_FAILED" },
          }));
          yield* this.retire(check, tasks);
          return;
        }
      }
      check = yield* this.retire(check, tasks);
      const fresh = yield* this.fresh(check);
      yield* this.checks.accept(check, fresh);
    },
    (effect, operation) =>
      effect.pipe(
        Effect.tapCause((cause) =>
          Effect.gen({ self: this }, function* () {
            const defect = Cause.findDefect(cause);
            if (Result.isFailure(defect)) return;
            const check = yield* this.checks.get(operation);
            if (check.custody.state === "retired")
              yield* this.checks.reject(check, "CAMPAIGN_CHECK_DEFECT");
            else
              yield* this.checks.update(check, () => ({
                custody: { error: "CAMPAIGN_CHECK_DEFECT" },
              }));
            yield* Effect.logError("Campaign check defect", defect.success);
          }),
        ),
        Effect.tapError((error: CrewError) =>
          Effect.gen({ self: this }, function* () {
            const check = yield* this.checks.get(operation);
            if (check.custody.state !== "retired")
              yield* this.checks.update(check, () => ({ custody: { error: error.code } }));
            else yield* this.checks.reject(check, error.code);
            yield* Effect.logWarning("Campaign operation retained for recovery", error.code);
          }).pipe(Effect.ignore),
        ),
      ),
  );
}
