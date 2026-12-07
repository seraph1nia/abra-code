# Spec Delta

## ADDED Requirements

### Requirement: Finishing consistently binds verification to the current candidate

Archival, publication and merge preparation SHALL freshly establish that the retained candidate belongs to the execution and approved scope, its Git head and tree match retained identity, and successful command verification and independent passing Review identify that same content. Review session binding and completed verifier retirement MUST remain valid. Applicable archive, delivered-commit and publication bindings SHALL also match at their respective gates.

#### Scenario: Verification fields exist but describe different content

- **WHEN** verification and Review receipts are present but a candidate ref, command-check head, Review head or content fingerprint differs
- **THEN** archival, publication or merge preparation refuses the applicable mismatch without treating field presence as verified content

#### Scenario: Publication or archive binds another tree

- **WHEN** delivery or merge preparation observes an archive tree, delivered commit or publication binding that differs from its current candidate
- **THEN** the mismatching gate refuses advancement and performs no corresponding publish or merge operation

#### Scenario: Review or command verification lacks its required binding

- **WHEN** the candidate content matches but Review names a foreign session, captured checks are unsuccessful or incomplete, or required verifier retirement is unconfirmed
- **THEN** the candidate cannot gain finishing authority from matching fingerprints alone

#### Scenario: Candidate changes between finishing observations

- **WHEN** an earlier candidate observation passed but candidate identity changes before a later publication or merge gate
- **THEN** that later gate observes the change and refuses the effect rather than reusing the earlier observation as lasting authority

#### Scenario: Independent Review follows an earlier producer assignment

- **WHEN** a retained candidate came from an earlier valid Apply assignment and still matches its approved scope and current verification, Review and publication evidence
- **THEN** its producer generation differing from the current controller generation is not by itself treated as a content conflict, while current action ownership and authorization remain required

### Requirement: Content consistency remains separate from action authorization

Matching candidate evidence SHALL establish content consistency only. Archival SHALL retain full-spec verification and task/archive gates; publication SHALL retain its workflow policy and ownership gates; merge SHALL retain exact-content human authorization, current generation and operation ownership, feedback obligations and forge protections. A prior observation MUST NOT become a reusable persisted readiness authorization.

#### Scenario: Consistent candidate lacks merge approval

- **WHEN** checks, Review and publication all identify the same candidate but current policy requires a missing or stale human merge approval
- **THEN** merge remains unauthorized and no merge request is sent

#### Scenario: Full-spec verification is incomplete

- **WHEN** command checks and Review identify the candidate but required specification verification or tracked implementation tasks are incomplete
- **THEN** the applicable full-spec gate still refuses advancement

#### Scenario: Action ownership is superseded

- **WHEN** a candidate observation succeeds and the operation or control generation is superseded before its effect is admitted
- **THEN** the observation cannot authorize publication or merge under the superseded owner
