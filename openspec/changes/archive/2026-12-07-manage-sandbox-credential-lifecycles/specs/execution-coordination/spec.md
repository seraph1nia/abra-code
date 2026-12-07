# Spec Delta

## ADDED Requirements

### Requirement: Credential refresh preserves execution authority

Credential refresh and transport reconnection MUST preserve existing pauses,
approvals, generation and actor UID checks, and uncertain external outcomes.
They MUST NOT send worker prompts or authorize lifecycle mutations.

#### Scenario: Credentials refresh during a paused execution

- **WHEN** current authentication becomes available
- **THEN** observation may reconnect
- **AND** pauses and approval obligations continue to block work

#### Scenario: A previous mutation has an uncertain outcome

- **WHEN** authentication is restored
- **THEN** existing postcondition recovery remains authoritative
- **AND** credential refresh does not itself replay the mutation
