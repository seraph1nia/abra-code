# Spec Delta

## ADDED Requirements

### Requirement: Choose verification continuation from current evidence and trigger

The controller SHALL preserve the verification stage and its wait or failure reason in making a continuation decision. Retry, explicit checkpoint and background reconciliation SHALL retain their distinct authority. Superseded evidence cannot advance work.

#### Scenario: In-scope review failure awaits explicit retry

- **WHEN** an owned execution is blocked after failed in-scope Review, automatic correction is disabled and the monitor rechecks it
- **THEN** it stays blocked. Explicit Retry returns it to Apply with the findings and invalidates previous verification and Review receipts.

#### Scenario: Review omitted specification evidence

- **WHEN** full-spec Review otherwise passed and the operator retries a verification failure for incomplete specification evidence
- **THEN** fresh checks and independent Review are required, with no new Apply turn solely for the omission.

#### Scenario: Scope remains disputed

- **WHEN** the current generation has an open Review scope decision and Retry is requested
- **THEN** the existing decision remains open and the controller refuses a replacement Apply turn.

#### Scenario: Stopping and late completion overlap

- **WHEN** stop is requested but unconfirmed, or a completion arrives for a superseded generation
- **THEN** continuation cannot replace the still-owned worker or advance from the stale result.

#### Scenario: The assigned session was suspended

- **WHEN** a confirmed suspension retains its current session, prompt and resume stage and the operator resumes
- **THEN** the controller reacquires capacity before continuing that assignment and preserves its approvals.

#### Scenario: Admission outcome is uncertain

- **WHEN** an explicit checkpoint sees an uncertain worker admission
- **THEN** it observes without replaying the prompt. Recovery can reconcile the recorded identity and cannot substitute a new instruction.
