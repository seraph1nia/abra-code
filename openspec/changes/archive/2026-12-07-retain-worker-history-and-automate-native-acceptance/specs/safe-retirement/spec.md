## ADDED Requirements

### Requirement: Actor retirement preserves every native session

Before deleting a sandbox actor, the controller MUST validate complete retained native-history receipts for every owned session on that actor. A provisional, missing, malformed, foreign or stale receipt MUST block deletion. Capture failure MUST still permit suspension. Explicit cleanup retry SHALL recover missing archives without admitting a provider turn and suspend the actor again on failure.

#### Scenario: Shared writer has one incomplete session

- **WHEN** Explore and Apply share an actor but only Apply has complete retained history
- **THEN** neither session permits deletion until Explore is also preserved

#### Scenario: Capture fails during stop

- **WHEN** a native page or controller storage write fails
- **THEN** the actor is suspended, capture progress is retained and retirement refuses deletion until recovery succeeds

#### Scenario: Worker resumes after capture

- **WHEN** a previously captured worker resumes native work
- **THEN** its previous final receipt no longer authorizes deletion
