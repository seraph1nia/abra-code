# Repository configuration delta

## ADDED Requirements

### Requirement: Select an AX installation for subsequent coding work

A repository operator SHALL be able to opt in to a qualified AX coding environment. Validation SHALL distinguish an invalid declaration from an unavailable installation and identify which workload can run. Each admitted execution SHALL retain the selected backend, installation, worker profile and applicable access configuration for its lifetime.

#### Scenario: An operator validates an AX declaration

- **WHEN** a declaration selects AX and its installation or profile reference is malformed or its preview port conflicts with a control port
- **THEN** validation identifies the setting to correct before an assignment can start or cluster resources can be created

#### Scenario: A valid installation cannot serve the requested workload

- **WHEN** an AX environment is unreachable or the selected profile has only qualified for command-only work and a writer is requested
- **THEN** the operator sees the specific blocker and the controller admits no writer on another backend

### Requirement: Cut over and roll back at the boundary of new work

Changing one project's coding backend SHALL affect future admissions only. Existing work, setup or verifier custody, paused assignments, and retained evidence SHALL continue to resolve through their recorded ownership across restart. Legacy records SHALL retain their previous execution and history semantics.

#### Scenario: Active work spans cutover and rollback

- **WHEN** a project switches from direct Substrate to AX, starts work, then rolls back while both backends own resources
- **THEN** the next admission uses direct Substrate, each existing execution resumes or retires on its original installation, and unrelated projects retain their previous selection

#### Scenario: An older record predates AX

- **WHEN** Abra reads an existing direct Substrate route or a legacy execution that never selected a sandbox
- **THEN** its historical backend, resource interpretation and evidence remain usable without synthesizing AX identities or creating a Task
