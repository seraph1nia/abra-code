# team-workspace-access Specification

## Purpose

Let individually authenticated users collaborate in one team workspace while keeping other teams' work private across browser requests and live connections.

## Requirements

### Requirement: Opt in to a local two-team installation

Operators SHALL be able to launch a loopback team web pilot with three seeded logins, two configured workspaces and a configurable OIDC issuer. The existing single-operator launch SHALL remain the default.

#### Scenario: An operator tries team mode with AX stopped

- **WHEN** the operator launches the documented development setup and signs in as each seeded account
- **THEN** Alice and Bob can browse Payments, Carol can browse Search, and login and browsing require no worker allocation or running AX installation

#### Scenario: Team configuration is invalid

- **WHEN** team mode lacks valid configuration or a user's mapped team backend is unavailable
- **THEN** Abra reports the failure and grants no fallback access to the default operator or another workspace

### Requirement: Authenticate an individual through the configured issuer

Abra SHALL admit a browser session only after a verified OIDC authorization-code exchange bound to the initiating browser, requiring S256 PKCE, state and nonce. The authenticated identity SHALL use issuer and subject. Abra SHALL resolve provider groups only from verified claims.

#### Scenario: The provider returns a valid signed identity

- **WHEN** the configured provider returns a valid code for the registered callback and the validated identity maps to exactly one team
- **THEN** Abra establishes a fresh session for that individual and workspace without exposing provider credentials to browser scripts, logs, agents or previews

#### Scenario: The exchange or identity is invalid

- **WHEN** the login transaction is missing, expired, replayed or belongs to another browser, or state, PKCE, nonce, issuer, audience, expiry or signature validation fails
- **THEN** Abra grants no authenticated session or workspace access

#### Scenario: Group claims cannot select a workspace

- **WHEN** verified claims lack usable groups or map to zero or multiple distinct workspaces
- **THEN** Abra denies workspace access before selecting any team backend

### Requirement: Accept only the intended browser return from Dex

In team mode the exact registered callback SHALL accept a top-level GET navigation classified as same-site or cross-site, subject to the expected Host, exact path and login transaction checks. Other protected routes SHALL retain existing Host, Origin and fetch-metadata checks.

#### Scenario: Dex sends the browser back

- **WHEN** a valid browser-bound login returns to the exact callback with either same-site or cross-site fetch metadata
- **THEN** Abra can complete the login and redirect to a clean application URL

#### Scenario: A request attempts to reuse the callback exception

- **WHEN** a callback arrives under another Host, path or method, as an iframe or subresource, or a foreign origin sends a workspace mutation or logout
- **THEN** Abra refuses the request without changing session or workspace state

### Requirement: Isolate team data and actions at the service boundary

Every protected web operation SHALL use the session's authorized workspace, including repositories, work graph, evidence, searches, chat, approval and live observers. A client-supplied identifier SHALL never grant access to another team.

#### Scenario: Two teammates collaborate

- **WHEN** Alice creates an issue and mentions it in chat and Bob signs in independently
- **THEN** Bob can find the issue and continue the Payments conversation while remaining identified as Bob

#### Scenario: A user requests another team's work

- **WHEN** Carol searches for a Payments phrase, opens a copied issue or report link, submits a Payments approval, or reconnects to its chat thread
- **THEN** the request reveals no Payments data, admits no Payments action and attaches no Payments observer

### Requirement: Authorize preview traffic throughout the session

Preview HTTP and WebSocket traffic SHALL require current workspace, session and worker authorization. The guest application MUST receive no Abra session credentials, preview grants or provider tokens.

#### Scenario: A preview address is copied

- **WHEN** Carol or a signed-out browser opens Alice's direct preview address or attempts its WebSocket upgrade
- **THEN** the gateway denies access before forwarding traffic, while Alice can still use the authorized preview

#### Scenario: Two teammates view the same running app

- **WHEN** Alice and Bob have live connections to the same authorized preview and Alice signs out
- **THEN** her preview access and connections are revoked, Bob's existing connection continues, and neither user's preview credential reaches the guest

### Requirement: Bound session lifetime and revoke browser access

Abra SHALL issue opaque host-only HttpOnly SameSite=Lax session cookies, marked Secure under HTTPS. Team sessions SHALL expire after 30 minutes from issuance. Logout and expiry SHALL invalidate the session, close its live access and preserve other users' sessions and admitted team work.

#### Scenario: Alice signs out and Carol signs in on the same tab

- **WHEN** Alice signs out with a chat stream and preview open and Carol subsequently signs in
- **THEN** Alice's old cookie is rejected, her streams and preview connections close, and Carol sees only Search state, including after reload or back navigation

#### Scenario: Membership changes during a session

- **WHEN** Bob loses Payments membership at the provider
- **THEN** fresh login uses current membership and any earlier grant ends by absolute session expiry, including its event streams and preview connections

### Requirement: Enforce ownership of the running controller’s data

A team controller SHALL validate the resources selected by its effective configuration before opening them. Applying repository declarations SHALL validate the whole incoming set against team ownership before any registration or change to active settings. The web listener SHALL admit each controller using its verified live identity and resource ownership at initial connection and reconnection.

#### Scenario: An alternate config selects the work database

- **WHEN** the default YAML describes a private database but the selected controller configuration points outside the team’s permitted storage
- **THEN** startup refuses before opening or creating that database
- **AND** a valid alternate configuration serves the work graph it actually selects

#### Scenario: A batch mixes valid and foreign repository declarations

- **WHEN** a team applies declarations that include a repository backed by another team’s local checkout or an alias of it
- **THEN** the controller rejects the batch before registration begins and keeps the previous active declarations and registrations

#### Scenario: The listener compares the running controllers

- **WHEN** the listener initially connects or reconnects and finds a different team home or supervisor, unverifiable team mode, overlapping reserved storage, or a shared enabled notebook origin
- **THEN** it refuses access through the conflicting connection, even if the manifest or default YAML appears valid
- **AND** with distinct, verified resources the listener routes each authorized group to its own team

### Requirement: Provide a usable team-private Basic Memory directory

An enabled team SHALL have a documented private memory location outside the controller homes and managed checkouts. Its identity SHALL survive a controller restart. Teams with memory disabled SHALL be able to start and browse without provisioning a memory provider.

#### Scenario: A team shares a persistent note

- **WHEN** Alice publishes a Payments note in the documented layout and both controllers restart
- **THEN** Bob can find and read the note in Payments, and a Search query or direct read by Carol reveals none of its contents

#### Scenario: A memory location overlaps another resource

- **WHEN** a proposed location overlaps a registered checkout, resolves through an escaping alias, or conflicts with another team’s reserved storage
- **THEN** the configuration is refused at the owning boundary before team web access can use the conflicting location

### Requirement: Give each team session store one web listener

Each configured team session store SHALL have at most one serving web listener. A listener SHALL acquire all of its teams or refuse startup. An unsuccessful start or process exit SHALL release its ownership, and an incumbent listener SHALL continue serving its sessions after a competing launch fails.

#### Scenario: A second listener uses a different port or manifest

- **WHEN** a second process tries to serve a configuration sharing even one team store with a running listener
- **THEN** it reports the ownership conflict before serving requests and releases any stores it acquired during startup
- **AND** logout through the incumbent closes the signed-out viewer’s workspace streams and preview connections while another authorized viewer stays connected

#### Scenario: The owner exits

- **WHEN** the owning web process stops normally or terminates unexpectedly
- **THEN** a replacement can serve those stores without manual cleanup, and revoked sessions stay revoked

### Requirement: Preserve guest application cookies on authorized previews

An authorized team preview SHALL support the guest application’s own host-only cookies on HTTP and WebSocket requests. Preview traffic SHALL keep Abra session and login cookies, preview credentials and provider authorization out of the guest. The guest SHALL be unable to set gateway-reserved cookies or broaden its cookies to another preview host through the gateway.

#### Scenario: A guest app uses a session cookie

- **WHEN** the guest sets its own host-only session cookie and the browser next requests an eligible path or opens a WebSocket on that preview
- **THEN** the guest receives its cookie on each authorized request and receives none of Abra’s credentials or the browser’s authorization header
- **AND** another preview host receives none of that host-only cookie

#### Scenario: Guest cookie and preview admission have separate lifetimes

- **WHEN** a browser keeps a guest cookie after its Abra session expires or the worker preview is revoked
- **THEN** further HTTP requests and WebSocket upgrades are denied before reaching the guest

### Requirement: Preserve authorized destinations when opening a fresh tab

Opening a fresh tab for the current authenticated browser session SHALL retain the requested workspace path, query and fragment. A tab carrying state for a previous identity SHALL clear that state and reset to the current workspace.

#### Scenario: Bob opens a Payments deep link

- **WHEN** Bob is signed in to Payments and pastes a shared issue link in a fresh tab with empty tab-local storage
- **THEN** the requested issue and selected view open at the supplied URL

#### Scenario: A tab belongs to the previous account

- **WHEN** a tab with Alice’s stored selection and draft is restored after Carol signs in
- **THEN** the tab opens Carol’s Search workspace and clears Alice’s selection and draft before they can be used
