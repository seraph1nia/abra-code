# Spec Delta

## ADDED Requirements

### Requirement: Validate team session storage before granting access

Team session and preview-grant reads SHALL validate consumed identity, expiry and binding fields before granting access. Malformed JSON or invalid row values SHALL produce a bounded safe failure and MUST NOT select a fallback workspace, fabricate identity or authorize traffic. Supported valid stored sessions SHALL retain their original expiry and revocation semantics.

#### Scenario: Stored identity is malformed

- **WHEN** a team session row contains malformed identity JSON or unusable identity fields
- **THEN** it grants no workspace or preview access and the failure exposes no identity payload or credentials

#### Scenario: Stored expiry is invalid

- **WHEN** a session or preview row contains an invalid expiry value
- **THEN** it cannot become a live session through numeric coercion or an optimistic default

### Requirement: Session and credential decisions share controllable time

Application-owned login, session, preview and credential time decisions SHALL use a controllable time source with explicit units. Absolute expiry and persisted retry times SHALL retain epoch meaning; elapsed waits and cache ages SHALL use elapsed time. Completing a slow renewal MUST NOT reuse a stale pre-renewal time to admit already expired credentials.

#### Scenario: Controlled time reaches session expiry

- **WHEN** the application clock reaches a session's original absolute expiry
- **THEN** new access is denied and its workspace and preview connections close while other valid sessions and admitted work remain intact

#### Scenario: Renewal completes after candidate expiry

- **WHEN** renewal returns material that has become expired or unusably close to expiry during the request
- **THEN** the application withholds access using current time and preserves the applicable credential-wait classification

#### Scenario: Persisted credential state survives restart

- **WHEN** a supported seconds-based credential receipt is read after restart
- **THEN** its expiry and retry deadlines keep their original units and meaning

### Requirement: Typed identities preserve distinct domain meanings

Typed integration contracts SHALL distinguish resource incarnations, submission identities, browser capability values and computed digest purposes where interchange would change meaning. Supported serialized values, accepted identity grammars and canonical bytes SHALL remain compatible; stronger types MUST NOT manufacture historical identity or change a stored hash.

#### Scenario: A caller interchanges resource identities

- **WHEN** a typed caller supplies an installation identity where a Task identity is required, or a browser token where a stored digest is required
- **THEN** the contract rejects that interchange before runtime use

#### Scenario: Existing captures cross an upgraded adapter

- **WHEN** a supported agent capture, web receipt or assignment is read and encoded by the new typed adapter
- **THEN** its IDs, digest inputs, canonical hash, omissions and authorization bindings remain unchanged

### Requirement: Decode consumed external fields and event payloads

Kubernetes observations, gateway stream events, team configuration and application-owned observation events SHALL validate consumed fields before use. Unrelated additive upstream fields SHALL remain compatible. Invalid data SHALL yield a source-specific bounded failure without qualification, a partial success claim or replacement of newer valid observer state.

#### Scenario: Native JSON is valid but has the wrong shape

- **WHEN** a native identity or qualification observation lacks a required consumed field
- **THEN** the operation reports invalid evidence and creates no qualification or resource authority

#### Scenario: A gateway event is malformed

- **WHEN** a bounded gateway stream contains invalid JSON or incompatible tool-call fields
- **THEN** the probe fails safely without retaining secret response bodies or claiming successful tool invocation

#### Scenario: Custom freshness event has invalid ordering fields

- **WHEN** an observer receives a malformed freshness or connection event
- **THEN** it preserves its last valid state and follows bounded repair behavior without interpreting the event as authority

### Requirement: Domain recovery uses typed failure identity

Recoverable AX, credential and renderer outcomes SHALL carry machine-readable failure identity independent of diagnostic wording. Recovery SHALL use that identity and applicable submission evidence. Public codes and bounded safe messages SHALL remain compatible, and unexpected defects, cancellation and mixed failure causes SHALL retain their distinct meanings.

#### Scenario: Renderer wording changes

- **WHEN** a renderer returns the same syntax, limit or forbidden-resource failure with different human-readable text
- **THEN** its public status remains the same without matching message fragments

#### Scenario: Cleanup defects accompany cancellation

- **WHEN** an operation ends with cancellation and an independent failure or cleanup defect
- **THEN** diagnostics preserve both meanings instead of relabeling the whole outcome as ordinary cancellation or a retryable wait
