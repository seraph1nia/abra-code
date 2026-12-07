# Spec Delta

## ADDED Requirements

### Requirement: Enforce campaign prerequisites on every admission route

For campaign members, controller admission SHALL validate current stage prerequisites alongside existing issue dependencies, authorization, ownership and capacity. Explicit starts, returning worker admissions and automatic scheduling MUST NOT bypass unresolved gates. Nonmembers SHALL retain existing behavior. Readiness SHALL expose the specific campaign blocker without granting execution authority.

#### Scenario: Explicit start targets a blocked stage

- **WHEN** a caller directly starts a contract-stage member before predecessor delivery and compatibility acceptance
- **THEN** admission refuses before allocating a worker or retaining a new active reservation and returns the stage blocker

#### Scenario: Scheduler sees the same blocked member

- **WHEN** automatic scheduling examines that member while independent work is eligible
- **THEN** the member remains blocked and unrelated work can obtain available capacity under the existing fairness policy

#### Scenario: An idle member returns after invalidation

- **WHEN** a new turn would activate a campaign member whose required checkpoint has become invalid
- **THEN** fresh admission remains blocked while historical prompt and ownership evidence remain intact

### Requirement: Revalidate campaign evidence before dependent publication

Before a campaign member's external publication or merge, the controller SHALL freshly validate the applicable predecessor checkpoint, preserved source vector and oracle identity. Matching member-level approvals MUST NOT substitute for campaign prerequisites. Unknown or changed prerequisite evidence SHALL block publication while retaining already completed side effects and their recovery identities.

#### Scenario: Predecessor changes between admission and publication

- **WHEN** the worker completes its own checks but a required predecessor ref or preservation receipt no longer matches
- **THEN** the controller refuses dependent publication, preserves the candidate and approval evidence, and exposes the failed campaign prerequisite

#### Scenario: A publication response was lost

- **WHEN** a stage was already published but its acknowledgement was lost before checkpoint invalidation
- **THEN** recovery inspects the original publication postcondition and records the actual outcome instead of pretending publication did not happen or issuing a replacement write

### Requirement: Own compatibility checks within existing coordination limits

A compatibility operation SHALL retain campaign/stage identity, generation, input vector and oracle identity before side effects. It SHALL reserve applicable existing capacity and own its execution through confirmed stop or retirement. Slow commands and native calls MUST run outside shared coordination; commits SHALL reject changed ownership or inputs.

#### Scenario: Two controllers request one stage check

- **WHEN** two controller processes request verification of the same campaign stage and input
- **THEN** at most one owns the command operation and the other observes that operation or a bounded busy state without allocating a second verifier

#### Scenario: Stop races with command completion

- **WHEN** compatibility verification is interrupted while its command is finishing
- **THEN** ownership and reserved resources remain held until stop or completion is confirmed, and late evidence cannot authorize a superseded checkpoint

#### Scenario: A long compatibility command is active

- **WHEN** an owned integration check runs for its declared bounded duration
- **THEN** unrelated issue reads, approvals and admissions remain available within existing capacity limits

### Requirement: Expose post-preflight drift as a partial outcome

Cross-repository freshness SHALL be reported as observed preflight evidence, not an atomic fence over independent remotes. After publication and during reconciliation, prerequisite observations SHALL be refreshed. Detected drift SHALL invalidate current campaign progression, retain the actual write and identify the stale checkpoint. It MUST NOT fabricate rollback, successful campaign acceptance or universal prevention of concurrent external changes.

#### Scenario: Predecessor moves after validation but before push

- **WHEN** a prerequisite ref moves after its successful preflight read and the dependent destination push actually succeeds
- **THEN** subsequent observation retains the delivered destination identity as a partial outcome, marks the prerequisite stale and blocks further campaign progression without claiming that the push was prevented

#### Scenario: Post-write observation is unavailable

- **WHEN** publication is confirmed but current prerequisite freshness cannot be established
- **THEN** delivery remains recorded while campaign acceptance and further progression remain unconfirmed until reconciliation obtains matching evidence

### Requirement: Preserve ordinary work across campaign migration and disablement

Adding campaign state SHALL preserve existing issue, request, batch, dependency and execution identities. Invalid or interrupted storage upgrades SHALL leave the previous authoritative state intact. Disabled pilot admission MUST NOT remove existing work or prevent safe stopping, preservation and cleanup of owned resources.

#### Scenario: Existing installation gains campaign support

- **WHEN** an installation with retained standalone and batch-created issues upgrades
- **THEN** their identities and retry behavior remain unchanged and no issue becomes a campaign member implicitly

#### Scenario: A storage upgrade fails

- **WHEN** campaign persistence cannot be upgraded completely
- **THEN** the previous database remains readable through its supported version without partial campaign ownership or rewritten historical receipts
