import { targetReceipts, planConflictOnStartedWork } from "./approval-receipts.ts";
import type { CheckpointOwner } from "@abracode/contracts/web/workspace-wire";
import { checkpointClaim, assertCheckpointClaim } from "./checkpoint-owner.ts";
import { reviewSatisfied } from "./proposal-review-contracts.ts";
import { WorkflowError } from "../errors.ts";
import {
  type AbsolutePath,
  type FormId,
  type IssueId,
  SessionId,
  Fingerprint,
  Commit,
  timestamp,
} from "@abracode/contracts/identities";

import { Effect } from "effect";
import { Form } from "@opencode/schema/form";
import {
  type Execution,
  type ManagedExecution,
  type Approval,
  CrewError,
  ensure,
} from "../domain.ts";
import { type Runtime } from "../opencode/runtime.ts";
import { readLeads } from "./leads/contracts.ts";
import { createHash } from "node:crypto";
import type { Git } from "../git/repository.ts";
import type { Records } from "../storage/store.ts";
import { scopeIdentity } from "../work/scope.ts";
import { approvedEvidence } from "./evidence.ts";

type Kind = "plan" | "merge";
type ApprovalTarget =
  | { kind: "plan"; fingerprint: Fingerprint }
  | { kind: "merge"; fingerprint: Commit };
type ApprovalCheckpoint = ApprovalTarget & { session_id: SessionId };
const retainedIdentity = (e: ManagedExecution, kind: Kind) =>
  kind === "plan" ? e.plan_fingerprint : e.delivered_commit;
const currentReceipts = (e: ManagedExecution, kind: Kind) =>
  targetReceipts(e, kind).current.filter((r) => !r.rejected_at);

/** Read-only content and receipt evidence. Observers receive no form or write adapter. */
export class CheckpointEvidence {
  constructor(private git: Git) {}

  plan(
    e: Execution,
    observeDocument?: (relative: string, content: string) => void,
  ): Effect.Effect<Fingerprint | undefined, CrewError> {
    if (e.workflow_policy !== "full-openspec")
      return Effect.succeed(e.scope && scopeIdentity(e.scope.revision, e.scope.contract));
    if (e.object_directory)
      return Effect.gen({ self: this }, function* () {
        if (!e.approved_plan_tree) return undefined;
        const dir = "openspec/changes/" + e.openspec_change;
        const tree = yield* this.git.run(e.object_directory!, [
          "rev-parse",
          "--verify",
          e.approved_plan_tree + ":" + dir,
        ]);
        const proposal = e.actor_spec?.status.artifacts.find(
          (a) => a.id === "proposal" && a.status === "done",
        );
        if (observeDocument && proposal) {
          const blob = yield* this.git.run(
            e.object_directory!,
            ["cat-file", "blob", tree + ":" + proposal.outputPath],
            { max_output_bytes: 65536, trim: false },
          );
          observeDocument(proposal.outputPath, blob);
        }
        return Fingerprint.make(
          createHash("sha256").update(e.openspec_change).update(tree).digest("hex"),
        );
      });
    return Effect.undefined;
  }

  /** Retained status alone never proves that current worktree content still matches. */
  status(e: Execution, kind: Kind) {
    const receipts = currentReceipts(e, kind);
    return receipts.some((a) => a.authorized_at)
      ? "approved"
      : receipts.length
        ? "pending"
        : "missing";
  }

  observe(e: ManagedExecution, session: SessionId, form: string) {
    return Effect.gen({ self: this }, function* () {
      const receipt = e.approval_receipts.find(
        (a) => a.session_id === session && a.form_id === form,
      );
      if (!receipt) return;
      let active =
        !receipt.rejected_at &&
        !receipt.authorized_at &&
        currentReceipts(e, receipt.kind).includes(receipt) &&
        (e.current_phase ===
          (receipt.kind === "plan" ? "awaiting_plan_approval" : "awaiting_merge") ||
          (receipt.kind === "plan" && planConflictOnStartedWork(e))) &&
        receipt.fingerprint === retainedIdentity(e, receipt.kind);
      if (active && !e.setup && receipt.kind === "plan" && e.workflow_policy === "full-openspec") {
        const observed = yield* this.plan(e).pipe(Effect.result);
        active = observed._tag === "Success" && observed.success === receipt.fingerprint;
      }
      return {
        active,
        ...(receipt.response_intent && { response_intent: receipt.response_intent }),
        ...(e.approval_receipts.some(
          (prior) =>
            prior.kind === receipt.kind &&
            prior.fingerprint === receipt.fingerprint &&
            prior.conflicting_native_answer,
        ) && { replaces_conflict: true }),
        ...(!e.setup && { issue_id: e.issue_id }),
        kind: receipt.kind,
        fingerprint: receipt.fingerprint,
        generation: e.control_generation,
      };
    });
  }

  assertPlan = Effect.fn("CheckpointEvidence.assertPlan")({ self: this }, function* (e: Execution) {
    const fingerprint = yield* this.plan(e);
    if (fingerprint !== e.plan_fingerprint)
      return yield* new WorkflowError(
        "PLAN_CHANGED",
        "Approved planning artifacts changed; prepare a new approval",
      );
    if (!reviewSatisfied(e))
      return yield* new WorkflowError(
        "PROPOSAL_REVIEW_PENDING",
        "Independent proposal review is pending",
      );
    if (e.plan_approval_required !== false && this.status(e, "plan") !== "approved")
      return yield* new WorkflowError("APPROVAL_REQUIRED", "Plan approval is missing or stale");
    return yield* approvedEvidence(e);
  });
}

export type ApprovalActorCheck = (session: SessionId) => Effect.Effect<void, CrewError>;

export const assertApprovalActor =
  (records: Records, runtime: Runtime, home: AbsolutePath): ApprovalActorCheck =>
  (session) =>
    Effect.gen(function* () {
      if (yield* records.workerAssignment(session))
        return yield* new WorkflowError("SELF_APPROVAL", "Workers cannot authorize decisions");
      const native = yield* runtime.session(session);
      if (
        native.agent !== "abra" ||
        native.directory !== home ||
        (yield* readLeads(records)).some(
          (lead) => lead.session_id === session || lead.retired_sessions.includes(session),
        )
      )
        return yield* new WorkflowError("ABRA_REQUIRED", "Use the central Abra session");
    });

/** Owns durable form ordering and retry collection; callers own locks and transitions. */
export class Authorizations {
  constructor(
    private records: Records,
    private runtime: Runtime,
    private evidence: CheckpointEvidence,
    readonly assertActor: ApprovalActorCheck,
    private validatePlanning?: (e: Execution) => Effect.Effect<void, CrewError>,
  ) {}

  reserveResponse = Effect.fn("Authorizations.reserveResponse")(
    { self: this },
    function* (
      owner: IssueId | CheckpointOwner,
      session: SessionId,
      form: FormId,
      fingerprint: string,
      response: NonNullable<Approval["response_intent"]>,
      answered: boolean,
    ) {
      yield* this.assertActor(session);
      const e = yield* checkpointClaim(this.records, session, form);
      if (
        e &&
        (typeof owner === "string"
          ? e.setup || e.issue_id !== owner
          : e.execution_id !== owner.execution_id ||
            e.control_generation !== owner.generation ||
            (owner.kind === "setup"
              ? !e.setup || e.repository_id !== owner.repository_id
              : e.setup || e.issue_id !== owner.issue_id))
      )
        return yield* new WorkflowError("STALE_FORM", "Checkpoint owner changed");
      if (!e)
        return yield* new WorkflowError("EXECUTION_MISSING", "No execution for this checkpoint");
      const observed = yield* this.evidence.observe(e, session, form);
      if (observed?.fingerprint !== fingerprint)
        return yield* new WorkflowError("STALE_FORM", "Checkpoint changed");
      yield* this.records.coordinateCommit(() =>
        Effect.gen({ self: this }, function* () {
          const currentOwner = yield* assertCheckpointClaim(this.records, e, session, form);
          yield* this.records.commitOwned(currentOwner, (current) => {
            const receipt = current.approval_receipts.find(
              (r) =>
                r.form_id === form && r.session_id === session && r.fingerprint === fingerprint,
            );
            ensure(receipt, "STALE_FORM", "Checkpoint changed");
            ensure(
              current.execution_id === e.execution_id &&
                current.control_generation === e.control_generation &&
                retainedIdentity(current, receipt.kind) === fingerprint,
              "STALE_FORM",
              "Checkpoint owner or target changed",
            );
            if (receipt.response_intent) {
              ensure(
                receipt.response_intent.authorize === response.authorize &&
                  (receipt.response_intent.authorize ||
                    (!response.authorize &&
                      receipt.response_intent.feedback === response.feedback)),
                "FORM_CONFLICT",
                "Another response was reserved for this checkpoint",
              );
              return;
            }
            ensure(
              !answered &&
                observed.active &&
                current.control_generation === e.control_generation &&
                current.current_phase === e.current_phase &&
                !receipt.authorized_at &&
                !receipt.rejected_at &&
                retainedIdentity(current, receipt.kind) === fingerprint,
              "STALE_FORM",
              "Checkpoint is no longer answerable",
            );
            return {
              approval_receipts: current.approval_receipts.map((r) =>
                r === receipt ? { ...r, response_intent: response } : r,
              ),
            };
          });
        }),
      );
    },
  );

  collect = Effect.fn("Authorizations.collect")(
    { self: this },
    function* (e: Execution, kind: Kind, supervisor: SessionId) {
      yield* this.assertActor(supervisor);
      const rejected = e.approval_receipts.findLast(
        (r) => r.kind === kind && r.fingerprint === retainedIdentity(e, kind),
      );
      if (
        rejected?.rejected_at &&
        !rejected.conflicting_native_answer &&
        rejected.response_intent?.authorize === false
      )
        return { execution: e, decision: "rejected" as const, receipt: rejected };
      if (kind === "plan") {
        if (e.workflow_policy === "full-openspec" && !planConflictOnStartedWork(e))
          yield* this.validatePlanning?.(e) ?? Effect.void;
        const fingerprint = yield* this.evidence.plan(e);
        if (
          e.workflow_policy !== "full-openspec" &&
          !(e.scope && e.scope.fingerprint === fingerprint && e.plan_fingerprint === fingerprint)
        )
          return yield* new WorkflowError(
            "SCOPE_CHANGED",
            "Scoped contract changed; explicitly revise and approve it",
          );
        if (!fingerprint || fingerprint !== e.plan_fingerprint)
          return yield* new WorkflowError("STALE_CHECKPOINT", "Checkpoint changed");
        return yield* this.collectIdentity(e, supervisor, { kind: "plan", fingerprint });
      }
      const fingerprint = e.delivered_commit;
      if (!fingerprint) return yield* new WorkflowError("STALE_CHECKPOINT", "Checkpoint changed");
      return yield* this.collectIdentity(e, supervisor, { kind: "merge", fingerprint });
    },
  );

  /** A native outage keeps the gate retryable at the same reserved identity. */
  reconcilePlan = Effect.fn("Authorizations.reconcilePlan")(
    { self: this },
    function* (e: Execution) {
      const fingerprint = e.plan_fingerprint;
      const receipt = e.approval_receipts.findLast(
        (r) => r.kind === "plan" && r.fingerprint === fingerprint,
      );
      const session = receipt?.session_id ?? e.supervisor_session_id;
      if (
        e.plan_approval_required === false ||
        !fingerprint ||
        !session ||
        (receipt &&
          !receipt.conflicting_native_answer &&
          (receipt.authorized_at || receipt.rejected_at))
      )
        return e;
      const actor = yield* this.assertActor(session).pipe(Effect.result);
      if (actor._tag === "Failure")
        return receipt?.delivered_at ? yield* markDelivery(this.records, e, receipt, undefined) : e;
      if (!receipt?.delivered_at && (yield* this.evidence.plan(e)) !== fingerprint)
        return yield* new WorkflowError("STALE_CHECKPOINT", "Checkpoint changed");
      const result = yield* this.collectIdentity(e, session, { kind: "plan", fingerprint }, true);
      return result.execution;
    },
  );

  /** Recollect retained forms without reauthorizing content; later admission rechecks it. */
  collectPending = Effect.fn("Authorizations.collectPending")(
    { self: this },
    function* (e: Execution) {
      if (e.current_phase === "awaiting_plan_approval") {
        e = yield* this.reconcilePlan(e);
        const rejected = targetReceipts(e, "plan").current.at(-1)?.rejected_at;
        return { execution: e, rejected: rejected ? ("plan" as const) : undefined };
      }
      if (e.current_phase !== "awaiting_merge") return { execution: e };
      if (targetReceipts(e, "merge").current.at(-1)?.rejected_at)
        return { execution: e, rejected: "merge" as const };
      for (const receipt of currentReceipts(e, "merge")) {
        if (receipt.kind !== "merge" || receipt.authorized_at) continue;
        yield* this.assertActor(receipt.session_id);
        const result: { execution: Execution; decision: "pending" | "approved" | "rejected" } =
          yield* this.collectIdentity(e, receipt.session_id, receipt);
        e = result.execution;
        if (result.decision === "rejected") return { execution: e, rejected: "merge" as const };
      }
      return { execution: e };
    },
  );

  private collectIdentity = Effect.fn("Authorizations.collectIdentity")(
    { self: this },
    function* (e: Execution, supervisor: SessionId, target: ApprovalTarget, automatic = false) {
      const checkpoint: ApprovalCheckpoint =
        target.kind === "plan"
          ? { kind: "plan", fingerprint: target.fingerprint, session_id: supervisor }
          : { kind: "merge", fingerprint: target.fingerprint, session_id: supervisor };
      return yield* collectForm(
        e,
        this.records,
        this.runtime,
        checkpoint,
        `Authorize ${target.kind} for ${e.issue_id} (${target.fingerprint.slice(0, 12)})`,
        target.kind === "plan"
          ? () =>
              Effect.gen({ self: this }, function* () {
                if ((yield* this.evidence.plan(e)) !== target.fingerprint)
                  return yield* new WorkflowError("STALE_CHECKPOINT", "Checkpoint changed");
                if (e.workflow_policy === "full-openspec" && !planConflictOnStartedWork(e))
                  yield* this.validatePlanning?.(e) ?? Effect.void;
              })
          : undefined,
        automatic,
      );
    },
  );
}

const markDelivery = <E extends ManagedExecution>(
  records: Records,
  e: E,
  receipt: Approval,
  delivered_at: Approval["delivered_at"],
) =>
  records.commitOwned(e, (current) => ({
    approval_receipts: current.approval_receipts.map((r) =>
      r.form_id === receipt.form_id && r.session_id === receipt.session_id
        ? { ...r, delivered_at }
        : r,
    ),
  }));

export const collectForm = Effect.fn("Authorizations.collectForm")(function* <
  E extends ManagedExecution,
>(
  e: E,
  records: Records,
  runtime: Runtime,
  checkpoint: ApprovalCheckpoint,
  title: string,
  validate?: () => Effect.Effect<void, CrewError>,
  automatic = false,
) {
  const { kind, fingerprint } = checkpoint;
  const assertCurrent = (current: ManagedExecution) =>
    ensure(
      retainedIdentity(current, kind) === fingerprint,
      "STALE_CHECKPOINT",
      "Approval checkpoint changed",
    );
  const reserved = yield* records.commitOwned(e, (current) => {
    assertCurrent(current);
    if (currentReceipts(current, kind).length) return;
    const entry: Approval =
      checkpoint.kind === "plan"
        ? {
            kind: "plan",
            fingerprint: checkpoint.fingerprint,
            session_id: checkpoint.session_id,
            form_id: Form.ID.create(),
          }
        : {
            kind: "merge",
            fingerprint: checkpoint.fingerprint,
            session_id: checkpoint.session_id,
            form_id: Form.ID.create(),
          };
    return {
      approval_receipts: [...current.approval_receipts, entry],
    };
  });
  const receipt = currentReceipts(reserved, kind)[0]!;
  const { session_id, form_id } = receipt;
  yield* assertCheckpointClaim(records, reserved, session_id, form_id);
  if (receipt.authorized_at) return { execution: reserved, decision: "approved" as const, receipt };
  const observed = yield* runtime.requestApproval(session_id, form_id, title, fingerprint).pipe(
    Effect.andThen(() => runtime.approval(session_id, form_id)),
    Effect.result,
  );
  if (observed._tag === "Failure") {
    if (!automatic) return yield* observed.failure;
    const held = receipt.delivered_at
      ? yield* markDelivery(records, reserved, receipt, undefined)
      : reserved;
    return { execution: held, decision: "pending" as const, receipt };
  }
  const decision = observed.success;
  if (decision === "pending") {
    const execution = receipt.delivered_at
      ? reserved
      : yield* markDelivery(records, reserved, receipt, yield* timestamp);
    return {
      execution,
      decision,
      receipt: execution.approval_receipts.find((r) => r.form_id === form_id)!,
    };
  }
  if (decision === "approved" && validate) yield* validate();
  const at = yield* timestamp;
  const matches = (r: Approval) =>
    r.kind === kind &&
    r.fingerprint === fingerprint &&
    r.session_id === session_id &&
    r.form_id === form_id;
  const saved = yield* records.coordinateCommit(() =>
    Effect.gen(function* () {
      yield* assertCheckpointClaim(records, reserved, session_id, form_id);
      return yield* records.commitOwned(e, (current) => {
        assertCurrent(current);
        const bound = current.approval_receipts.find(matches);
        ensure(bound, "STALE_CHECKPOINT", "Saved approval form changed");
        if (decision === "approved" ? bound.authorized_at : bound.rejected_at) return;
        ensure(
          !bound.authorized_at && !bound.rejected_at,
          "STALE_CHECKPOINT",
          "Saved approval decision changed",
        );
        const disagrees =
          bound.response_intent && bound.response_intent.authorize !== (decision === "approved");
        const answer = disagrees
          ? { conflicting_native_answer: decision }
          : decision === "approved"
            ? { authorized_at: at }
            : { rejected_at: at };
        return {
          approval_receipts: current.approval_receipts.map((r) =>
            r === bound ? { ...r, ...answer } : r,
          ),
        };
      });
    }),
  );
  const settled = saved.approval_receipts.find(matches)!;
  if (settled.conflicting_native_answer)
    return yield* new WorkflowError(
      "FORM_CONFLICT",
      "The saved response and the native answer disagree. Request a fresh approval for this revision and answer the new form.",
    );
  return { execution: saved, decision, receipt: settled };
});
