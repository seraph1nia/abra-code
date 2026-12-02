# Tasks

## 1. Enforce ownership in the running controller

- [x] 1.1 Start disposable controllers with an alternate `ABRACODE_CONFIG`. Show that a valid configuration serves its selected work graph and an out-of-team database fails before the file is opened or created. Enforce the same local ownership rules for repository roots, local repository sources and file-backed notebook credentials.
- [x] 1.2 Reject an apply containing both a valid declaration and a foreign local repository before either is registered or the active configuration changes. Cover existing registrations and filesystem aliases as well as a successful subsequent apply.
- [x] 1.3 Admit each backend using its running controller’s verified home, supervisor and effective resource identities on startup and reconnection. Reject unavailable or incompatible controllers and cross-team collisions, including a shared notebook origin. Remove the listener’s duplicate YAML interpretation. Keep credentials out of the identity response.

The [CLI bootstrap](../../../packages/runtime/src/opencode/bootstrap.ts) can open the work graph before [plugin initialization](../../../packages/runtime/src/opencode/application.ts). [Config apply](../../../packages/runtime/src/config/application.ts) rereads declarations, and [backend discovery](../../../packages/runtime/src/web/backend.ts) can replace a cached native client. These are separate entry points to exercise.

## 2. Make team Basic Memory usable

- [x] 2.1 Update the pilot instructions with the chosen private sibling layout. Accept that location through controller startup and memory access. Reject overlaps with either controller home, checkouts or the peer’s memory, including aliases. Verify disabled memory requires no provider.
- [x] 2.2 Publish a Payments note, restart, then show Bob can find and read it and Carol cannot. Exercise the configured memory service through a team-backed operation.

The [provider](../../../packages/runtime/src/memory/provider.ts) already checks physical paths against controller and project directories. The [memory integration fixture](../../../packages/runtime/tests/integration/agent-memory.test.ts) already uses sibling directories.

## 3. Give the web listener exclusive ownership

- [x] 3.1 Run independent web processes with different ports and overlapping team stores. Verify exactly one can serve each store, an unsuccessful or partially acquired launch releases its stores, and the incumbent keeps serving.
- [x] 3.2 Verify a replacement starts after both graceful and abrupt owner exit. Through the incumbent, verify Alice’s logout drains her workspace and preview streams, Bob stays connected, and the replacement rejects Alice’s revoked session.

The [file lock implementation](../../../packages/runtime/src/storage/lock.ts) already supports nonblocking, process-scoped ownership. The stable identity here is the team store, even when two manifests name it differently.

## 4. Preserve guest cookies in previews

- [x] 4.1 Round-trip a guest-issued host-only session cookie through an authorized HTTP request and WebSocket upgrade. Verify Abra-reserved cookies and authorization are stripped on both transports, reserved or domain-wide response cookies are blocked, and another preview host cannot receive the guest cookie.
- [x] 4.2 Keep guest requests subject to the existing session and worker checks. Verify a retained guest cookie cannot reopen a logged-out or revoked preview.

The [gateway regression](../../../packages/runtime/tests/integration/preview-gateway.test.ts) currently asserts that the entire cookie header is absent. Assert which cookie reaches the guest and which credentials are absent instead.

## 5. Preserve fresh-tab links and account-switch cleanup

- [x] 5.1 Open a copied Payments issue URL with a query and fragment in a fresh tab in Bob’s signed-in browser. Verify the destination and selected view survive initialization and reload.
- [x] 5.2 Restore an Alice tab after Carol signs in. Verify the previous draft and selection are cleared, Back cannot restore Payments content, and Carol can still use Search.

The [session bootstrap](../../../apps/web/public/assets/team-session.js) reads one browser-wide marker and one tab-local marker. Empty tab storage is expected on a pasted link in a new tab.

## 6. Verify the complete change

- [x] 6.1 Rebuild the web app. Run the focused controller, configuration, memory, listener, preview and browser regressions, including the disposable [Dex journey](../../../docs/verification/team-workspaces.md) and single-operator preview path.
- [x] 6.2 Run `pnpm check` and `pnpm test:all` on the finished revision. Record the results and any independently reproducible failures.
