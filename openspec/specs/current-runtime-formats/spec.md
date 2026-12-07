# current-runtime-formats Specification

## Purpose

Define which runtime inputs AbraCode accepts and what happens to incompatible stored data during normal use and recovery.

## Requirements

### Requirement: Use the current configuration and persisted formats

The controller, web app and worker SHALL use the supported format at each boundary. An obsolete input SHALL confer no access or execution authority. Reading an unsupported record SHALL leave its contents intact.

#### Scenario: An unsupported record is present

- **WHEN** a caller encounters an obsolete publication, assignment, or execution format
- **THEN** it is absent from current-format discovery or the operation reports unavailable evidence
- **AND** the caller does not reconstruct authority or repeat an earlier external effect.

#### Scenario: Retry a current operation

- **WHEN** a current producer loses the acknowledgement for an accepted operation and retries after a restart
- **THEN** its bound receipt identifies the original result using the current format.

#### Scenario: Start a fresh installation

- **WHEN** an operator uses the shipped configuration and onboarding workflow
- **THEN** the installation can execute work, publish a result and retrieve it through current workspace tools.
