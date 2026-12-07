# Spec Delta

## ADDED Requirements

### Requirement: Routine refresh uses no model turn

Routine controller credential refresh SHALL run in connection preflight without
model diagnostics or code-repair budget consumption. Refresh MUST NOT create
execution authority.

#### Scenario: A controller token expires

- **WHEN** an authenticated operation needs a current token
- **THEN** the platform helper renews it automatically
- **AND** no worker or diagnostic prompt is submitted
