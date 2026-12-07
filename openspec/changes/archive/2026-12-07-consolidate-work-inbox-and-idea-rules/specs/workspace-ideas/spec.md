# Spec Delta

## ADDED Requirements

### Requirement: Enforce idea provenance at ordinary issue creation

Every ordinary issue creation path SHALL resolve request replay and validate a first-time idea source as part of accepting the issue. The selected reference must identify the current local wording in the owning workspace and the excerpt must appear there contiguously. Only the accepted excerpt and its reference accompany the issue.

#### Scenario: An invalid source reaches the issue writer directly

- **WHEN** a caller creates ordinary work with a missing, foreign or stale reference, or with a paraphrased excerpt
- **THEN** creation fails and leaves no new issue, dependency, event or accepted request
- **AND** the caller can correct the rejected input and retry with that request identity.

#### Scenario: An accepted request is retried after source loss

- **WHEN** the original normalized input is retried after its local idea disappears
- **THEN** the caller receives the same issue and accepted excerpt
- **AND** changed input under the same request identity is rejected as a request conflict.

### Requirement: Use one local idea reference

Live search and detail SHALL return local idea references. Used in work SHALL validate the selected local identity and wording version in the authorized workspace before returning a page of issue references. Work excerpts, chat drafts and publication inputs SHALL use the same local reference. Identical accepted local requests SHALL replay from their destination receipt.

#### Scenario: Verify a live selection with and without linked work

- **WHEN** an authorized operator looks up work for a current local idea
- **THEN** the result lists that idea's accepted issues in stable pages or returns a successful empty page if there are none
- **AND** a missing, foreign or stale selection reports an unavailable or stale source, distinguishable from an empty page.

#### Scenario: A workspace opens an unsupported work database

- **WHEN** the workspace opens a database with an unsupported work schema version
- **THEN** it reports a version error and leaves the database intact.
