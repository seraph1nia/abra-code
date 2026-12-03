# Spec Delta

## ADDED Requirements

### Requirement: Preserve endpoint-specific live observation evidence

Live observations SHALL preserve each native endpoint's activity and authorization context. Any adopted reuse SHALL be limited to demonstrably equivalent reads within that observation and MUST NOT cross actors or teams, hide fresh state in later requests or provide cached authorization to mutations. Combined retained and native evidence SHALL preserve their independent consistency limits. Endpoint-specific independent reads remain the selected implementation where no equivalent inventory exists.

#### Scenario: Aggregate supervision reads several actors

- **WHEN** one aggregate observation reads sessions served by distinct native actors
- **THEN** each actor supplies its own activity evidence and another actor's inventory cannot be substituted merely because the method name matches

#### Scenario: Later request follows a native state change

- **WHEN** activity changes after an observation completes
- **THEN** a subsequent observation obtains fresh activity rather than a result retained by the earlier request

#### Scenario: Two teams observe concurrently

- **WHEN** separate authorized teams use an observation service simultaneously
- **THEN** no shared read returns another team's session data or client authority

### Requirement: Browser observation has one disposable lifetime

A mounted browser observation SHALL own its connection attempts, repair reads, retry delays, invalidation batching and visibility subscription. Disposal SHALL stop that owned activity and prohibit late publication without stopping native work, replaying input or discarding retained drafts. Hidden-page suspension, bounded reconnect and baseline ordering SHALL retain their existing semantics.

#### Scenario: Disposal occurs during baseline repair

- **WHEN** the workspace observation is disposed while a baseline request or backoff is active
- **THEN** its requests and retries end, no later result changes the disposed view and no native Stop or input admission occurs

#### Scenario: Page is hidden during reconnect

- **WHEN** an observation becomes hidden while a retry is scheduled and later becomes visible
- **THEN** retry behavior follows the existing visibility rules and establishes one eligible connection rather than duplicate reconnect loops

#### Scenario: A stale epoch arrives during repair

- **WHEN** an old subscription emits after a newer valid baseline has been established
- **THEN** it cannot replace the newer state and any required repair remains bounded

### Requirement: Shared producers retain independent observer lifetimes

Observers sharing a producer SHALL each receive their own valid baseline and applicable ordered updates. Releasing one subscription SHALL release its local work without terminating another subscriber or the underlying native execution. Producer failure SHALL yield one bounded terminal or reconnect outcome per live subscriber.

#### Scenario: One subscriber detaches

- **WHEN** two subscriptions share a feed and one detaches
- **THEN** the other continues receiving updates and the detached subscription retains no active listener or retry

#### Scenario: Producer fails with both subscribers live

- **WHEN** a shared producer fails unexpectedly
- **THEN** each live subscription receives its own bounded failure or reconnect outcome without hanging indefinitely or submitting work
