# Spec Delta

## MODIFIED Requirements

### Requirement: Isolate work evidence by cell

Each cell SHALL retain its own controller, issue graph, native account, memory reservation, repository objects, session store and private artifacts. Search, exact-ID reads, decisions, previews and observation streams SHALL resolve through the authenticated cell only. Shared UI assets MUST NOT supply access to private state.

#### Scenario: A valid campaign identifier is copied across cells

- **WHEN** a user in cell B requests the known issue identifier from cell A
- **THEN** no title, repository, receipt, decision, artifact or preview content from cell A is disclosed

#### Scenario: State survives three-cell restart

- **WHEN** three cells retain distinct fixture work and restart with the same validated homes
- **THEN** each cell reopens only its own prior identities and evidence without borrowing an available peer controller

### Requirement: Preserve exactly-one-cell authentication

An authenticated identity SHALL select exactly one configured group/cell. Missing or ambiguous membership SHALL remain denied. A browser session and its document bindings SHALL authorize only that selected cell. The pilot MUST NOT introduce implicit organization switching or reuse a previous cell's session after another identity signs in.

#### Scenario: Identity belongs to two pilot groups

- **WHEN** login returns membership in two configured cells
- **THEN** access is denied without choosing a default cell or exposing either cell's workspace

#### Scenario: Browser changes from one cell to another

- **WHEN** a user signs out of one account and signs in to an account in another cell
- **THEN** the former draft, selected issue, cached private content and active streams cannot be restored by reload or browser history

### Requirement: Preserve existing launch modes

The existing two-team manifest and single-operator launch SHALL remain supported. Generalizing cell count MUST NOT require team configuration for ordinary local operation or silently enable evaluation execution. Operator documentation SHALL describe the bounded trusted-host model and the separate evidence needed for stronger tenancy claims.

#### Scenario: Existing two-team installation starts

- **WHEN** an unchanged valid two-team manifest is used
- **THEN** authentication, private resources, retained history and revocation retain their existing behavior

#### Scenario: Local operator starts without a team manifest

- **WHEN** the existing local launch is used
- **THEN** it attaches to the existing local controller without provisioning pilot cells or starting evaluation work

## RENAMED Requirements

- FROM: `### Requirement: Isolate campaign and work evidence by cell`
- TO: `### Requirement: Isolate work evidence by cell`
