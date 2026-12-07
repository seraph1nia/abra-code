# workspace-ideas Specification

## Purpose

Let an operator keep exact wording in the AbraCode workspace until they decide whether an idea belongs in a conversation, a task or shared memory.

## Requirements

### Requirement: Save an idea once in the current workspace

On explicit capture, AbraCode SHALL retain the exact wording under a stable local reference without a registered repository, title or notebook connection. Reusing the same request identity and content SHALL return the same reference across retries, concurrent submissions and restarts.

#### Scenario: An acknowledgement is lost

- **WHEN** a capture of multiline text commits, its reply is lost and the operator retries after restart
- **THEN** the operator finds one idea with the original line breaks and receives the same reference
- **AND** a retry with different wording reports a conflict and leaves the saved idea intact

#### Scenario: Capture before registering a project

- **WHEN** the operator explicitly saves an idea with zero registered repositories
- **THEN** they can retrieve it immediately and the capture creates no task, assignment or memory publication

### Requirement: Retrieve ideas only in their owning workspace

The central workspace and its Supervisor SHALL offer the same local selection by reference and paged search by literal text, tag and UTC creation date. Results SHALL have deterministic ordering and distinguish two ideas with identical wording. Private collection access SHALL remain confined to the authorized workspace.

#### Scenario: Search past a tied timestamp

- **WHEN** multiple ideas share a creation time and the operator pages through a fixed set of matches
- **THEN** chat and workspace return each matching reference once, in the same newest-first order, with the selected reference resolving to the full wording

#### Scenario: Use a reference outside its workspace

- **WHEN** another team’s controller receives a reference from the first team, or a managed worker requests private collection access
- **THEN** the caller cannot browse or retrieve the source wording

### Requirement: Accept a local excerpt through ordinary work intake

A first work request using an idea SHALL require the operator’s chosen goal, registered repository, matching local source version and exact contiguous excerpt. The resulting issue SHALL retain the accepted excerpt and source identity for authorized lookup and retry.

#### Scenario: Hand off one sentence

- **WHEN** the operator accepts the second sentence of a private idea for a coding task and repeats the request after a lost response
- **THEN** the same issue retains that sentence, the worker receives only the accepted excerpt as idea context, and Used in work finds the issue

#### Scenario: Source does not match

- **WHEN** first intake receives a missing or stale reference or an excerpt absent from the selected version
- **THEN** it asks for a fresh selection and creates no issue

### Requirement: Initialize Ideas in the work database

A fresh workspace SHALL create its Ideas collection in the current work schema. Reopening the workspace SHALL retain its saved ideas and their versioned references.

#### Scenario: Open a fresh workspace

- **WHEN** the workspace initializes a new work database
- **THEN** its Ideas collection is empty and ready for the first capture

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
