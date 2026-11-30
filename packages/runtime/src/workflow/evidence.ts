import { Effect, Schema } from "effect";
import {
  ProvisionedEvidenceSchema,
  ApprovedEvidenceSchema,
  VerifiedEvidenceSchema,
  DeliveredEvidenceSchema,
} from "../storage/contracts.ts";
export {
  ProvisionedEvidenceSchema,
  ApprovedEvidenceSchema,
  VerifiedEvidenceSchema,
  DeliveredEvidenceSchema,
} from "../storage/contracts.ts";
import { CrewError, type ManagedExecution } from "../domain.ts";

export type ProvisionedEvidence = typeof ProvisionedEvidenceSchema.Type;
export type VerifiedEvidence = typeof VerifiedEvidenceSchema.Type;
export type DeliveredEvidence = typeof DeliveredEvidenceSchema.Type;
export type ProvisionedExecution<E extends ManagedExecution = ManagedExecution> = E &
  ProvisionedEvidence;
export type ApprovedExecution<E extends ManagedExecution = ManagedExecution> = E &
  typeof ApprovedEvidenceSchema.Type;
export type VerifiedExecution<E extends ManagedExecution = ManagedExecution> = E & VerifiedEvidence;
export type DeliveredExecution<E extends ManagedExecution = ManagedExecution> = E &
  DeliveredEvidence;

function provisionedExecution<E extends ManagedExecution>(e: E): e is ProvisionedExecution<E> {
  return Schema.is(ProvisionedEvidenceSchema)(e);
}
function approvedExecution<E extends ManagedExecution>(e: E): e is ApprovedExecution<E> {
  return Schema.is(ApprovedEvidenceSchema)(e);
}
function verifiedExecution<E extends ManagedExecution>(e: E): e is VerifiedExecution<E> {
  return Schema.is(VerifiedEvidenceSchema)(e);
}
function deliveredExecution<E extends ManagedExecution>(e: E): e is DeliveredExecution<E> {
  return Schema.is(DeliveredEvidenceSchema)(e);
}

const missing = (phase: string) =>
  Effect.fail(new CrewError("INVALID_DATA", `${phase} execution is missing required evidence`));
export const provisionedEvidence = <E extends ManagedExecution>(
  e: E,
): Effect.Effect<ProvisionedExecution<E>, CrewError> =>
  provisionedExecution(e) ? Effect.succeed(e) : missing("Provisioned");
export const approvedEvidence = <E extends ManagedExecution>(
  e: E,
): Effect.Effect<ApprovedExecution<E>, CrewError> =>
  approvedExecution(e) ? Effect.succeed(e) : missing("Approved");
export const verifiedEvidence = <E extends ManagedExecution>(
  e: E,
): Effect.Effect<VerifiedExecution<E>, CrewError> =>
  verifiedExecution(e) ? Effect.succeed(e) : missing("Verified");
export const deliveredEvidence = <E extends ManagedExecution>(
  e: E,
): Effect.Effect<DeliveredExecution<E>, CrewError> =>
  deliveredExecution(e) ? Effect.succeed(e) : missing("Delivered");
