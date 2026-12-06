# Spec Delta

## ADDED Requirements

### Requirement: Marking a stream for refresh preserves committed inventory progress

Recording a refresh request SHALL use the stream's current eligibility and preserve committed scan progress, retry deadlines and revocations across workspace connections and restarts.

#### Scenario: Another reader commits the next page

- **WHEN** a refresh observes a completed scan and another connection then commits a partial scan with a continuation before the refresh request is recorded
- **THEN** the committed items, continuation, watermark and attempt time survive reopening the workspace
- **AND** the next eligible read continues from that cursor.

#### Scenario: Eligibility changes before refresh is recorded

- **WHEN** a peer records a retry deadline, a credential or partition cooldown, or revokes the partition after the initial observation
- **THEN** the refresh respects the current restriction and preserves its deadline
- **AND** a refresh marker cannot recreate a revoked stream or restore access to its cached items.

#### Scenario: Refresh a current, eligible stream

- **WHEN** an operator explicitly refreshes a completed stream before its ordinary freshness interval expires
- **THEN** the stream becomes eligible for the existing bounded refresh process and the operator can observe the updated inventory.
