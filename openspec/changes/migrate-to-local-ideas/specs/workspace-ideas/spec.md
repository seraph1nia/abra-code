# Spec Delta

## Purpose

Let an operator keep exact wording in the AbraCode workspace until they decide whether an idea belongs in a conversation, a task or shared memory.

## ADDED Requirements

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
