# Spec Delta

## Purpose

Let individually authenticated users collaborate in one team workspace while keeping other teams' work private across browser requests and live connections.

## ADDED Requirements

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
