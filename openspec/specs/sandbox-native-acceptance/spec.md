# sandbox-native-acceptance Specification

## Purpose

Make native sandbox acceptance reproducible without manual fixture assembly or changes to an existing shared development deployment.

## Requirements

### Requirement: One command owns disposable acceptance

A single documented command SHALL bootstrap an isolated pinned sandbox, build and publish this checkout's worker, run actor and preview probes plus setup, lightweight and full OpenSpec journeys serially, and retain commands, results and cleanup evidence. Provider credentials SHALL come from an explicitly selected profile without changing shared gateway configuration or minting credentials. Fixture Git remotes MUST remain disposable.

#### Scenario: Successful acceptance

- **WHEN** prerequisites and the selected provider are available
- **THEN** the command runs every case and returns success only after evidence and owned-resource cleanup are verified

#### Scenario: Failure or interruption

- **WHEN** setup or a native case fails or the command receives termination
- **THEN** it retains the failure, attempts cleanup of all owned resources and returns nonzero with cleanup status

### Requirement: Acceptance leaves shared resources untouched

The command MUST use a unique cluster, private state and owned image tag, retain evidence outside private state and stop only owned children. It MUST refuse unavailable prerequisites before allocating resources and MUST report cleanup failures rather than claim success.

#### Scenario: Existing shared cluster is busy

- **WHEN** other actors occupy the user's development cluster
- **THEN** acceptance uses its own cluster without scaling, suspending or deleting shared actors
