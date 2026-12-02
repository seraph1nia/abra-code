# Spec Delta

## ADDED Requirements

### Requirement: Resolve Git evidence through a typed read

Consumers of external Git commit and tree identities SHALL decode command results before using them as workflow evidence. Malformed successful output, command failure and valid evidence that conflicts with the expected identity SHALL retain distinguishable meanings. Invalid output MUST NOT become a defect or advance a checkpoint.

#### Scenario: Git returns success with a malformed object ID

- **WHEN** a candidate, planning, setup or visibility read receives a successful revision lookup with a malformed commit or tree ID
- **THEN** the caller observes a typed invalid-evidence failure and no invalid ID is retained or used to advance work

#### Scenario: An object ID is valid

- **WHEN** a supported SHA-1 or SHA-256 ID is returned
- **THEN** the read preserves the validated ID and its object kind, and a mismatch with the captured candidate or tree keeps its existing domain diagnostic
