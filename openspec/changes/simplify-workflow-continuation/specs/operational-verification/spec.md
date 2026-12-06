# Spec Delta

## MODIFIED Requirements

### Requirement: Inject communication and crash-window faults

Operational verification SHALL cover message-heavy, failure-heavy and restart workloads with stable request identities. Faults SHALL include lost admission/notification receipts, omitted replies, provider failure, interruption, unavailable native observations, adjacent contradictory idle events, event duplication/reordering/loss and queued consumption races. Isolated service/controller restarts SHALL be exercised before admission, after uncertain admission, during worker execution/required response, lead notification, report publication and delivery/cleanup. Assertions SHALL check finite recovery, no duplicate independent instructions, preserved decisions, current-generation authority and no lost accepted outcomes.

#### Scenario: Worker deliberately omits one answer

- **WHEN** a deterministic worker completes a successfully observed request turn without its required response
- **THEN** the same original obligation keeps its identity, admits zero automatic reminders and exposes one actionable incident across repeated observations

#### Scenario: Restart overlaps external commit

- **WHEN** a disposable service restarts after native admission, lead notification or report publication but before its controller receipt
- **THEN** the existing identities reconcile without duplicate instructions, notifications or artifact publication

#### Scenario: Event stream drops a completion

- **WHEN** the runner suppresses a completion event
- **THEN** bounded periodic reconciliation discovers the actual retained outcome without relying on event delivery alone
