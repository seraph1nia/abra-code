# operational-verification Specification

## Purpose

Verify controller recovery with disposable native resources and stable request evidence across failures and restarts.

## Requirements

### Requirement: Exercise continuation and response races

Operational verification SHALL exercise omitted replies, lost native acknowledgements, ambiguous events and restarts at retained checkpoints. Tests SHALL verify that current authority, exact request identities and accepted outcomes survive these races.

#### Scenario: Worker deliberately omits one answer

- **WHEN** a deterministic worker completes a successfully observed request turn without its required response
- **THEN** the same original obligation keeps its identity, admits zero automatic reminders and exposes one actionable incident across repeated observations

#### Scenario: Restart overlaps external commit

- **WHEN** a disposable service restarts after native admission, lead notification or report publication but before its controller receipt
- **THEN** the existing identities reconcile without duplicate instructions, notifications or artifact publication

#### Scenario: Event stream drops a completion

- **WHEN** the runner suppresses a completion event
- **THEN** bounded periodic reconciliation discovers the actual retained outcome without relying on event delivery alone
