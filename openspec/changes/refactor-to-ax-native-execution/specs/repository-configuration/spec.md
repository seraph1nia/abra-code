# Repository configuration delta

## ADDED Requirements

### Requirement: Admit managed work through AX-native configuration

New managed executions SHALL require qualified AX configuration. Authored direct Substrate backend selection SHALL be rejected during offline validation. Missing AX configuration SHALL produce an actionable admission error without allocating a host worker or implicitly provisioning infrastructure.

#### Scenario: An old direct-backend declaration is supplied

- **WHEN** an operator validates a declaration selecting direct Substrate execution
- **THEN** validation reports the unsupported execution setting and the AX configuration required, without any infrastructure side effect

#### Scenario: AX has not been configured

- **WHEN** managed work is started for a repository without AX configuration
- **THEN** admission explains the missing setup and creates no fallback worker or native prompt

### Requirement: Preserve legacy evidence during an AX-native transition

Retained historical executions SHALL remain inspectable on their original source, history and delivery evidence without contacting or waking infrastructure. Management of a live legacy resource SHALL be refused with instructions to drain it using its supported prior version; no existing resource SHALL be silently relabeled as AX-native.

#### Scenario: A completed direct execution is opened

- **WHEN** a user opens an execution created before the AX-native transition
- **THEN** its retained diff, history, reports and delivery receipts remain readable without acquiring an AX Task

#### Scenario: An operator tries to resume an old live owner

- **WHEN** the execution requires a removed direct-backend or private-template lifecycle path
- **THEN** the action preserves its recorded identities and explains the prior-version drain requirement before any external mutation
