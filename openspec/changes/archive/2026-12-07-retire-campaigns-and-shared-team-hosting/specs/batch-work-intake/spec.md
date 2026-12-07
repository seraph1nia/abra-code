# Spec Delta

## ADDED Requirements

### Requirement: Coordinate ordinary issues across repositories

A batch SHALL accept registered repositories on a per-issue basis and honor dependencies across repositories. Each issue SHALL use its own repository workspace and existing approval, verification and delivery rules.

#### Scenario: API and consumer ship in sequence

- **WHEN** a consumer issue depends on an API issue in another registered repository
- **THEN** starting the consumer is refused while the dependency is open. After the API closes, the consumer can be claimed, verified, reviewed and delivered when its own conditions permit.
