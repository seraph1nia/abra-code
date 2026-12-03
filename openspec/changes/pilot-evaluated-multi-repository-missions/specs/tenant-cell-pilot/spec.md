# Spec Delta

## Purpose

Generalize the existing trusted-operator team installation into a bounded local cell pilot and retain evidence of resource isolation and independent controller restart.

## ADDED Requirements

### Requirement: Validate every configured cell pair

A team manifest SHALL accept two through ten cells with distinct names, group mappings, canonical controller homes and retained native identities. Validation SHALL reject overlap, aliases and resource reuse across every pair, including later entries. Existing private-resource checks SHALL apply to each cell before its resources are opened or reused.

#### Scenario: Three independent cells are declared

- **WHEN** a manifest names three distinct private homes and group mappings
- **THEN** all three are admitted under the same existing authentication rules without relying on fixed first/second-cell positions

#### Scenario: A later entry aliases an earlier cell

- **WHEN** the tenth entry reuses the third entry's canonical home, session identity, group or reserved resource
- **THEN** installation refuses the conflicting configuration and releases any partial listener ownership without adopting another cell's state

#### Scenario: Manifest exceeds the supported bound

- **WHEN** a manifest contains fewer than two or more than ten cells
- **THEN** it is rejected before controller or session-store mutation

### Requirement: Preserve exactly-one-cell authentication

An authenticated identity SHALL select exactly one configured group/cell. Missing or ambiguous membership SHALL remain denied. A browser session and its document bindings SHALL authorize only that selected cell. The pilot MUST NOT introduce implicit organization switching or reuse a previous cell's session after another identity signs in.

#### Scenario: Identity belongs to two pilot groups

- **WHEN** login returns membership in two configured cells
- **THEN** access is denied without choosing a default cell or exposing either cell's workspace

#### Scenario: Browser changes from one cell to another

- **WHEN** a user signs out of one account and signs in to an account in another cell
- **THEN** the former draft, selected campaign, cached private content and active streams cannot be restored by reload or browser history

### Requirement: Isolate campaign and work evidence by cell

Each cell SHALL retain its own controller, issue graph, campaign records, native account, memory reservation, repository objects, session store and private artifacts. Search, exact-ID reads, decisions, previews and observation streams SHALL resolve through the authenticated cell only. Shared UI assets MUST NOT supply access to private state.

#### Scenario: A valid campaign identifier is copied across cells

- **WHEN** a user in cell B requests the known campaign or issue identifier from cell A
- **THEN** no title, repository, receipt, decision, artifact or preview content from cell A is disclosed

#### Scenario: State survives three-cell restart

- **WHEN** three cells retain distinct fixture work and restart with the same validated homes
- **THEN** each cell reopens only its own prior identities and evidence without borrowing an available peer controller

### Requirement: Contain controller unavailability to the affected cell

After successful shared-listener startup, loss or intentional stop of one cell SHALL make its own requests unavailable without disconnecting healthy peers. Reconnect SHALL validate the returning controller's retained identity before serving it. Unavailable state MUST NOT trigger routing to another cell or imply that owned work was cancelled.

#### Scenario: One controller stops during peer observation

- **WHEN** cell A stops while users in cells B and C have active observations
- **THEN** A receives an explicit unavailable state while B and C retain usable work reads and session streams

#### Scenario: Another controller appears at the old endpoint

- **WHEN** reconnect to A's endpoint presents B's identity or a conflicting replacement
- **THEN** A remains unavailable and no peer state is exposed or adopted

### Requirement: Retain session and preview revocation across cells

Logout and session expiry SHALL revoke the applicable user's workspace and preview streams while preserving unrelated valid sessions. Copied preview URLs and stale document bindings SHALL NOT bypass cell authentication. Requests forwarded to preview guests MUST NOT expose controller, provider or sign-in credentials.

#### Scenario: One of two same-cell viewers signs out

- **WHEN** one viewer logs out while another authorized same-cell viewer and a peer-cell viewer remain connected
- **THEN** only the signed-out viewer loses its protected streams and valid peer sessions continue

#### Scenario: Foreign cell opens an active preview

- **WHEN** a user from another cell opens a copied live preview address
- **THEN** it is denied before receiving guest application content or privileged credentials

### Requirement: Own only disposable pilot resources

Pilot provisioning and cleanup SHALL use a declared private root and recorded resource identities, without reading personal credentials or managing existing user installations. The report SHALL distinguish controller/browser isolation from actually qualified worker isolation. A cell without its own applicable worker qualification MUST NOT gain execution access from another cell's installation.

#### Scenario: Only one cell has qualified execution

- **WHEN** the migration runs in cell A while B and C exercise native controller and browser isolation without worker assignments
- **THEN** evidence states that coverage exactly and does not claim three-cell worker-fleet isolation or reuse A's execution credentials for peers

#### Scenario: Cleanup follows partial startup

- **WHEN** the pilot fails after starting only some declared controllers
- **THEN** it cleans up only its recorded controllers and fixture resources and preserves unrelated processes, homes and retained evidence

### Requirement: Preserve existing launch modes

The existing two-team manifest and single-operator launch SHALL remain supported. Generalizing cell count MUST NOT require team configuration for ordinary local operation or silently enable campaign/evaluation execution. Operator documentation SHALL describe the bounded trusted-host model and the separate evidence needed for stronger tenancy claims.

#### Scenario: Existing two-team installation starts

- **WHEN** an unchanged valid two-team manifest is used
- **THEN** authentication, private resources, retained history and revocation retain their existing behavior

#### Scenario: Local operator starts without a team manifest

- **WHEN** the existing local launch is used
- **THEN** it attaches to the existing local controller without provisioning pilot cells or starting evaluation work
