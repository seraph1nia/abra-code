# AX-native execution

## Purpose

Make AX the single execution platform for managed Abra workers and measure its architectural benefit without weakening the product's recovery, authorization or evidence contracts.

## ADDED Requirements

### Requirement: Delegate managed execution to AX

Every newly admitted managed worker SHALL use an AX Task. AX SHALL own Task provisioning, lifecycle and Gateway binding. Abra SHALL retain work ownership, native assignment admission and delivery gates, and SHALL NOT provide a selectable direct Substrate execution backend.

#### Scenario: An operator starts managed work

- **WHEN** registered work is started with valid AX configuration
- **THEN** the assigned worker uses its captured AX installation and Task identity, and no direct Substrate execution path is available

### Requirement: Reuse declarative workspace preparation

Tasks SHALL inherit a qualified versioned Workspace compute profile and retain independent writable state. Repository preparation SHALL preserve exact source and setup ordering. Abra SHALL NOT create per-worker secret templates to configure individual Tasks.

#### Scenario: Independent Tasks share preparation

- **WHEN** two Tasks use the same prepared Workspace and qualified profile
- **THEN** both receive the expected base and preparation while one Task's edits and native session state cannot appear in the other

#### Scenario: Review receives a local-only candidate

- **WHEN** a candidate exists only in Abra's retained Git objects
- **THEN** a fresh verifier and independent Review receive that exact head, with setup completed against the required source and no publishing credential

### Requirement: Keep credentials outside worker configuration

Worker model traffic SHALL use declared platform credential injection with placeholder-only guest configuration. Native control SHALL authenticate its caller through the qualified platform route. Task metadata, guest state, logs and browser responses SHALL exclude real model and installation credentials.

#### Scenario: The caller lacks the authorized platform identity

- **WHEN** a neighboring principal or worker attempts native control or bypasses its authorized route
- **THEN** access is denied before protected data or controller authority is disclosed

#### Scenario: Live credentials change

- **WHEN** a platform secret rotates or one running Task's access is withdrawn
- **THEN** authorized requests use the refreshed credential within a measured bound, withdrawal is confirmed for the captured Task, and a separate authorized Task continues

### Requirement: Preserve the qualified trust and recovery contract

The supported deployment SHALL remain an isolated installation with one trusted controller. Assignment and incarnation validation, exact prompt recovery, mid-tool pause, preview revocation and complete history before deletion SHALL remain enforced. Unsupported replacements SHALL be preserved and refused.

#### Scenario: A stale route races replacement

- **WHEN** attachment, lifecycle or preview access observes an actor or Task other than its captured incarnation
- **THEN** it refuses access or mutation, preserves uncertainty and does not adopt the successor

#### Scenario: A response is lost before pause and restart

- **WHEN** an accepted native prompt reply is lost and the controller restarts after pausing inside its tool
- **THEN** the original tool continues after explicit resume, with one admitted prompt, one candidate and retained custody

### Requirement: Measure the complete architecture comparison

The comparison SHALL retain reproducible diffs against raw Substrate and dual-backend revisions, native parity receipts and separate accounting of production source, tests, installation and documentation. Deleted responsibilities, retained dependencies and new operating costs SHALL be identified independently of line counts.

#### Scenario: The AX-native result is larger or cannot preserve a guarantee

- **WHEN** qualification or the architectural comparison reveals a retained responsibility, extra cost or unsupported guarantee
- **THEN** the report records that result without claiming simplification, silently dropping behavior or adding a custom platform service to force a positive outcome
