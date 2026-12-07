# runtime-services Specification

## Purpose

Give application-owned I/O and background work explicit lifetimes so failed startup, cancellation, reuse and shutdown release resources predictably without changing durable workflow authority.

## Requirements

### Requirement: Release partially acquired resources

Application startup and lazy resource acquisition SHALL register cleanup before initialization can fail. Failed acquisition SHALL release resources already opened by that attempt and SHALL permit a later valid attempt without retaining a poisoned acquisition result.

#### Scenario: Database initialization fails after opening

- **WHEN** a team session or memory receipt database opens but initialization fails
- **THEN** the attempt closes its handle and returns a bounded failure without serving requests from the partial resource

#### Scenario: Shared client initialization fails

- **WHEN** several callers share a failing acquisition and a prerequisite is subsequently repaired
- **THEN** they receive the failed attempt's outcome and a later attempt can acquire a usable resource

### Requirement: Application shutdown owns background work

Closing an application instance SHALL cancel or drain its owned observers, refresh jobs and client requests before releasing resources they use. Shutdown SHALL preserve durable receipts and uncertain work, release no other instance's resources, and report unresolved external termination instead of claiming it stopped.

#### Scenario: Refresh and observer are active at shutdown

- **WHEN** an instance closes while a refresh and connection listener are active
- **THEN** their owned activity ends before its clients and databases are released and no late result is published

#### Scenario: One instance closes beside another

- **WHEN** two independent instances use different resources and one closes
- **THEN** the surviving instance continues using its own clients, registrations and retained state

### Requirement: Shared connections preserve resource identity

Concurrent acquisition of the same captured resource SHALL share bounded connection work. Connections SHALL be isolated by the full applicable installation, endpoint and assignment identity. Reuse MUST NOT substitute for current ownership, credential or authorization checks, and invalidation SHALL prevent an old acquisition from becoming the current connection.

#### Scenario: Concurrent callers acquire one resource

- **WHEN** eligible callers request the same current connection concurrently
- **THEN** one connection acquisition serves them and final release cleans it exactly once

#### Scenario: Assignment changes during acquisition

- **WHEN** the captured assignment or endpoint changes before acquisition completes
- **THEN** the old result cannot be adopted for the successor or grant access without its current identity checks

### Requirement: Explicit dependency replacement controls I/O

Application embedding interfaces SHALL allow required storage, process, network and clock dependencies to be supplied explicitly. An application-owned adapter with a missing required dependency MUST NOT silently acquire a host driver. Documented standalone convenience entry points SHALL remain explicitly distinguishable from composed application execution.

#### Scenario: An isolated caller supplies a process adapter

- **WHEN** an embedded operation runs with a supplied process adapter
- **THEN** its process requests use that adapter and cannot fall back to executing a host command

#### Scenario: Composition omits a required dependency

- **WHEN** an application is composed without a required I/O dependency
- **THEN** the missing requirement is exposed through its composition contract rather than discovered through unintended live host access
