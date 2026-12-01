# Typed contracts delta

## MODIFIED Requirements

### Requirement: Decode and migrate durable records explicitly

Every plugin-owned execution, project, setup, operation, decision and attention record SHALL have a versioned validated contract. Recognized supported legacy records SHALL migrate without changing issue/session/worktree identity, recorded policy, pending obligations or authentic authorization evidence. Unknown future versions, unsupported formats or impossible states MUST remain preserved and unavailable for mutation, with actionable diagnostics.

#### Scenario: Existing full-spec execution upgrades

- **WHEN** a supported valid pre-versioning execution with pending approval is loaded after upgrade
- **THEN** migration retains its native IDs, fingerprints, approval state and claim and does not issue a new authorization

#### Scenario: Incomplete legacy state

- **WHEN** a supported legacy record lacks evidence required to resume its recorded phase
- **THEN** the system preserves the original data and requests recovery rather than inventing a receipt or replaying a mutation

#### Scenario: Unknown record version does not disappear

- **WHEN** a scan encounters an execution written by an unsupported newer version
- **THEN** the execution remains visible as unavailable for mutation and other valid executions remain inspectable

### Requirement: Refactoring retains evidence and immutable identities

Internal restructuring SHALL preserve supported stored identities, approval bindings, captured policy and schema evidence, histories, uncertain effects, unknown additive evidence and original supported legacy records. New update interfaces MUST enforce the existing append-only and immutable-evidence rules. Unsupported data MUST remain preserved and unavailable for mutation.

#### Scenario: Existing execution resumes after upgrade

- **WHEN** an installation upgrades while supported work has a pending approval, uncertain admission, external custody or incomplete cleanup
- **THEN** restart retains those exact obligations and identities without replay, fabricated historical evidence or new authorization

#### Scenario: Scoped update attempts to rewrite history

- **WHEN** a scoped write removes a prior reply, changes captured report inputs or replaces an immutable approval or publication identity
- **THEN** validation rejects the write and preserves the original record

#### Scenario: Future additive evidence is retained

- **WHEN** a compatible record containing unrecognized additive evidence receives a supported owned-field update
- **THEN** that evidence remains intact according to the supported compatibility decoder rather than being silently discarded

## ADDED Requirements

### Requirement: Support only current AX execution formats

Direct Substrate and private-template AX adapter execution formats SHALL be unsupported, with no migration, legacy execution reader or prior-version drain handler. Their original bytes SHALL remain untouched by ordinary reads. Preserving unsupported bytes MUST NOT require decoding that execution format or presenting its historical views. Existing compatibility for unrelated supported product records SHALL remain unchanged.

#### Scenario: Experimental execution state is loaded

- **WHEN** a project, execution, setup or retained worker resource uses the removed direct or private-template execution format
- **THEN** ordinary record diagnostics identify unsupported data without migrating it, reading its legacy execution history, contacting its resources or creating AX custody; the supported transition is fresh state, and any retirement of unsupported external resources remains an explicit administrator operation

### Requirement: Provisioned execution resources require AX custody

Supported provisioned worker, verifier and setup records SHALL include their AX installation, atespace, Task UID, underlying actor UID and profile identity. Records that omit required custody or mix removed template fields with AX identity MUST be rejected before external use. A pending preparation record without an allocated resource SHALL remain valid without fabricated resource identity.

#### Scenario: A worker resource omits Task identity

- **WHEN** a saved provisioned worker has an actor name and UID but lacks its required AX custody
- **THEN** decoding rejects it before worker access, observation, lifecycle mutation or prompt admission and does not supply today's configuration as historical evidence

#### Scenario: Obsolete fields accompany otherwise valid custody

- **WHEN** a resource contains private-template fields alongside a valid AX Task binding
- **THEN** it is rejected as unsupported rather than stripping the obsolete fields to make it appear current

#### Scenario: Preparation is awaiting resource allocation

- **WHEN** a supported preparation intent has not yet provisioned a resource
- **THEN** it remains representable without a fake Task, actor or profile identity and cannot authorize worker access until actual custody is recorded
