# Spec Delta

## ADDED Requirements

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
