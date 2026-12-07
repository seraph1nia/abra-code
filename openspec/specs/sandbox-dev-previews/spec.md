# sandbox-dev-previews Specification

## Purpose

Let users interact with an issue's running web app inside Abra through Substrate-native ingress while preserving independent preview origins and controller-owned lifecycle boundaries.

## Requirements

### Requirement: Preview ports are explicit captured repository settings

Repository configuration SHALL accept one optional preview port, validated as an integer from 1 to 65535 excluding the native control-service port. New executions SHALL capture this setting. Configuration changes MUST NOT silently retarget active executions. Missing preview configuration SHALL preserve existing work behavior and require no preview resources.

#### Scenario: Repository opts into a preview

- **WHEN** a repository declares preview port 3000 and a new execution is claimed
- **THEN** that execution retains port 3000 as its sole preview destination
- **AND** an invalid, reserved or additional port declaration is rejected by configuration validation.

#### Scenario: Configuration changes during work

- **WHEN** an execution captured port 3000 and the repository declaration changes to port 4000
- **THEN** the active execution retains port 3000 and subsequent executions capture port 4000.

#### Scenario: Repository has no preview declaration

- **WHEN** a user inspects an issue without a captured preview port
- **THEN** Preview explains that configuration is needed without starting a process, allocating a preview route or blocking other work.

### Requirement: Independent actor previews share internal port numbers

Abra SHALL route each available preview through authenticated Substrate-native ingress to its issue's current running writer actor and captured port. Browser responses MUST NOT contain Substrate certificates, tokens, control-service credentials or arbitrary upstream selectors. Preview app traffic MUST NOT receive infrastructure credentials. Browser-supplied routing headers MUST NOT select an actor or port.

#### Scenario: Four actors all listen on port 3000

- **WHEN** four eligible issues have different running writer actors serving distinct apps on port 3000 and the pool has sufficient capacity
- **THEN** each preview reaches only its mapped app and their browser addresses are distinct
- **AND** previewing one issue does not redirect another issue's preview.

#### Scenario: Caller attempts to select another destination

- **WHEN** a request uses an unknown preview hostname or supplies actor, port, URL or control-service routing overrides
- **THEN** the gateway rejects an unknown mapping and ignores or rejects routing overrides without reaching another destination.

### Requirement: Preview browser origins are isolated

Each preview SHALL have its own loopback hostname and origin, distinct from Abra and other previews, with the app served at its URL root. Scripts, cookies and storage MUST remain isolated between these origins. Parent frame policy SHALL permit registered preview origins while preserving existing API origin guards and opaque report-export isolation. The preview gateway MUST NOT listen on public interfaces.

#### Scenario: App scripts access their surroundings

- **WHEN** an app uses its own storage, cookies, forms and scripts in the preview iframe
- **THEN** its own functionality works while it cannot read Abra or another preview's DOM, cookies or storage
- **AND** requests from it cannot bypass Abra's existing API mutation guards.

#### Scenario: Browser opens a retained report beside a preview

- **WHEN** preview embedding is enabled and a user opens an exported report
- **THEN** the report retains its existing opaque origin and network restrictions rather than inheriting the live app's iframe permissions.

### Requirement: Dev-server HTTP and hot reload remain usable

The preview SHALL support root-relative assets, deep links, app HTTP methods, streamed responses and WebSocket upgrades through the same mapped destination. It SHALL preserve the public application authority and origin needed for redirects and hot reload while preventing app traffic from inheriting Abra's API restrictions. Unsupported absolute URLs or separate backend ports SHALL require documented app configuration rather than arbitrary forwarding.

#### Scenario: App navigates and hot reloads

- **WHEN** a compatible app loads root-relative assets, reloads a deep link, submits a form, receives a stream and opens its hot-reload WebSocket
- **THEN** these requests reach the correct actor's app and an app edit updates the preview without restarting the dev server or Abra.

#### Scenario: App requires proxy configuration

- **WHEN** a dev server rejects the public hostname or generates URLs outside the single exposed port
- **THEN** the preview documentation identifies the allowed-host, reachable-bind-address and public hot-reload URL settings needed for the supported setup.

### Requirement: The issue inspector embeds a live app without controlling work

Both issue inspector layouts SHALL provide a lazy Preview tab with a titled sandboxed iframe, reload and open-in-browser actions. App scripts, forms and its own origin SHALL be permitted while top-level navigation stays restricted. Preview controls MUST NOT launch servers, prompt workers, invoke controller resume or change issue state, and MUST NOT undo an Abra-managed pause. Closing the tab SHALL release its browser resources without stopping native work.

#### Scenario: User opens and reloads a preview

- **WHEN** a running eligible issue has a reachable configured dev server and the user selects Preview then reload
- **THEN** the iframe displays that app and reload navigates the preview without admitting agent input or restarting its process
- **AND** chat drafts and other inspector navigation remain intact on desktop and narrow screens.

#### Scenario: App cannot be embedded

- **WHEN** app frame policy, authentication or browser behavior prevents useful iframe interaction
- **THEN** the user can still open the same preview in a new browser tab
- **AND** Abra does not claim rendering success based solely on an iframe load event or silently remove the app's frame restrictions.

### Requirement: Abra lifecycle changes revoke preview traffic before suspension

Preview admission SHALL validate the current execution generation, writer actor UID and running eligibility. For lifecycle changes performed through Abra, revocation SHALL prevent new requests, cancel pending connections and drain active HTTP/WebSocket traffic before suspension, replacement or retirement. Stale URLs MUST NOT resume paused work. Explicit resume SHALL require fresh eligibility checks and a new preview address.

#### Scenario: Pause overlaps a connection attempt and hot reload

- **WHEN** a user pauses an issue through Abra while its preview has an active stream or WebSocket and another request is establishing a tunnel
- **THEN** preview admission stops, pending and active traffic closes before confirmed suspension, and repeated requests to the old address cannot wake that actor
- **AND** other eligible issues' previews remain usable.

#### Scenario: User explicitly resumes the issue

- **WHEN** the controller confirms explicit resumption of the original valid writer assignment
- **THEN** Preview can acquire a new address after fresh checks, while the revoked address remains unavailable
- **AND** a missing dev-server listener is reported without implicitly launching it.

#### Scenario: Writer assignment ends or actor retires

- **WHEN** Abra stops or replaces the writer assignment, hands work to an independent verifier or Review actor, or retires the writer
- **THEN** its preview route is revoked and it cannot silently target a historical session, check actor or Review actor.

### Requirement: Preview observations state native transport limits

Detected actor UID/state drift or unknown ownership SHALL fail preview admission closed and expose recovery guidance. Restart SHALL invalidate old addresses and require fresh validation. Status SHALL distinguish transport availability from iframe rendering. Documentation SHALL scope lifecycle guarantees to Abra-managed transitions and disclose that native ingress cannot atomically prevent concurrent external suspension or recreation from racing admission.

#### Scenario: Actor is replaced outside Abra

- **WHEN** a preview eligibility check observes an actor UID different from the captured writer UID
- **THEN** the old mapping is revoked and the user sees an identity-recovery state rather than an automatic retarget
- **AND** documentation does not claim that preflight checks atomically prevent external replacement or suspension during a request already crossing native ingress.

#### Scenario: Controller restarts or Substrate becomes unavailable

- **WHEN** the controller restarts or current ownership or transport cannot be established
- **THEN** old addresses are invalid after restart, new admission fails closed while ownership is unknown, and Preview reports the observed availability without changing native lifecycle state.

#### Scenario: Dev server is absent or iframe events are misleading

- **WHEN** the actor is eligible but its server refuses connections, or an iframe fires load without an observable app render
- **THEN** Abra distinguishes server-unreachable evidence from unknown embedding success and keeps external opening or retry available as appropriate.

### Requirement: Preview resources have bounded owned lifetimes

Abra SHALL bound preview admission and connection establishment and release owned listeners, retries, connections and registry entries on disposal or revocation. Failed or slow previews MUST NOT hold global coordination or indefinitely prevent a lifecycle stop. Preview unavailability MUST NOT hide other issue views, imply verified delivery or count as a verification receipt.

#### Scenario: One dev server stalls

- **WHEN** one preview fails to connect or stops responding during an active stream
- **THEN** the user can pause its issue and inspect other issues without waiting indefinitely for that server
- **AND** controller shutdown releases all owned preview network resources.
