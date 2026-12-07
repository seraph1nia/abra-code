# Spec Delta

## ADDED Requirements

### Requirement: Observe one local commit for issue and execution changes

A change to claim, block, resume or close an issue together with its execution checkpoint SHALL be atomic with its graph history. Independent controllers SHALL reject stale ownership and preserve concurrent reports. External requests retain their own intents and postcondition checks.

#### Scenario: Claim interrupted

- **WHEN** a process terminates before or after changing an eligible open issue into a claimed provisioning execution
- **THEN** another process sees either the prior unclaimed state (possibly with a visible counted reservation) or the new matching issue owner and provisioning checkpoint. Retrying records the claim once.

#### Scenario: Block, resume or close interrupted

- **WHEN** a process terminates on either side of one of these commits
- **THEN** after reopen the issue status, matching checkpoint and history agree. Closure requires confirmed delivery or accepted research and required cleanup.

#### Scenario: A competing writer wins

- **WHEN** a worker report or stop commits between observation and a stale completion
- **THEN** the stale write is refused or safely rebased on current evidence, preserving the stop and report.

#### Scenario: Fresh startup overlaps an older controller

- **WHEN** a proposed fresh installation shares active, incompatible or ambiguous state with an older controller
- **THEN** startup refuses before writing, starting monitors or issuing external commands. A disjoint fresh installation opens normally.
