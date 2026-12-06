# Spec Delta

## ADDED Requirements

### Requirement: Request an explicit follow-up for a missing reply

A confirmed missing required worker or lead reply SHALL yield one actionable incident for the original request in every supervision mode. Only explicit authorized follow-up may admit a response-only instruction. Repeated observation, restart or retry of the original request SHALL preserve its identity and shall not synthesize an answer.

#### Scenario: Completion has no reply

- **WHEN** consumption and successful completion are proved and the required answer is still missing after restart
- **THEN** the operator sees the original request and clearing action once. Reconciliation submits zero prompts.

#### Scenario: An operator requests a follow-up

- **WHEN** an authorized explicit follow-up names the unresolved request twice with the same retry identity
- **THEN** at most one new response-only prompt is admitted to the current recipient under applicable capacity and generation checks. Its answer settles only the original request.

#### Scenario: An answer races with the request

- **WHEN** the answer has already settled or the recipient is paused, superseded or revoked before admission
- **THEN** the follow-up cannot create a new turn from stale authority. An accepted answer remains readable.

#### Scenario: Evidence is ambiguous

- **WHEN** consumption or successful completion cannot be established
- **THEN** retain the uncertainty and the obligation without declaring a verified missing reply or issuing a replacement.

## REMOVED Requirements

### Requirement: Recover a verified missing response once

**Reason**: Automatic response-only reminders are retired.

**Migration**: Use the explicit follow-up after the predecessor messaging delta is reconciled. Fresh installations require no legacy reminder conversion.

### Requirement: Bound response recovery across restart and races

**Reason**: Automatic response-only reminders are retired.

**Migration**: Use the explicit follow-up after the predecessor messaging delta is reconciled. Fresh installations require no legacy reminder conversion.
