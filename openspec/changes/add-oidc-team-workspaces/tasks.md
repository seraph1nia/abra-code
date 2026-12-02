# Tasks

## 1. Launch the team pilot

- [x] 1.1 Add and document an opt-in Compose Dex setup with the pinned release, hashed demo passwords, Payments and Search memberships, and one registered Abra client. Demonstrate issuer discovery from the backend and browser login on distinct loopback hostnames with a matching callback. Confine any development HTTP allowance to the explicit loopback issuer.
- [x] 1.2 Provide team configuration and startup for two distinct controller homes, native service identities and persistent team data. Reject aliased homes or services and ambiguous mappings. Confirm the original single-operator launch works independently and team mode never falls back to it.

## 2. Establish and revoke identity

- [x] 2.1 Complete browser-bound OIDC code login with the server-side client selected in the proposal. Cover rejected state, verifier, nonce, issuer, audience, expiry and signature, including wrong-browser and repeated callbacks. A verified issuer/subject with exactly one resolved team reaches its workspace.
- [x] 2.2 Allow same-site and cross-site top-level GET returns to the exact callback. Prove Host/path, navigation type, login transaction and same-origin mutation checks still reject the negative cases in the spec.
- [x] 2.3 Provide session status and same-origin POST logout using host-only HttpOnly SameSite=Lax cookies, Secure under HTTPS. Store only a digest of the random session secret with identity, group snapshot and deadline in private SQLite. Confirm logout and absolute expiry revoke access, old sessions cannot be replayed and the backend discards provider tokens.

The existing [global request guard](../../../packages/runtime/src/web/server.ts) evaluates Host, Origin and fetch metadata before routes. Exercise the real redirect through the browser-facing origin.

## 3. Enforce workspace and session access

- [x] 3.1 Resolve the authenticated team before every protected HTTP read, mutation and stream, including raw chat handlers and native backend selection. Exercise distinct repositories, history, reports, approvals and chats. Enable optional search or tool sources only with team-scoped data and credentials. AX availability must not gate login or browsing.
- [x] 3.2 Present sign-in, signed-in identity, workspace and logout controls. On identity loss or change, tear down observers, clear cached queries, selections and drafts, and discard late responses. Verify reload, back navigation and reconnect with the two accounts in one tab.
- [x] 3.3 Authorize direct preview HTTP requests and WebSocket upgrades for the signed-in viewer and current worker. A copied URL alone grants no access. Keep preview credentials scoped to their origin and strip authentication material before forwarding. Logout or expiry drains that viewer's connections while another authorized viewer stays connected. Worker pause, handoff and retirement still revoke the entire preview.

[Web bootstrap](../../../packages/runtime/src/cli/web.ts) currently selects a single backend. The [preview gateway](../../../packages/runtime/src/sandbox/preview-gateway.ts) reuses target routes and forwards app headers. Cover the actual listener as well as the frame wrapper.

## 4. Verify the three-account journey

- [x] 4.1 Run focused HTTP, streaming and preview-gateway regressions with positive and denied requests, expired grants, both callback site classifications and failed team selection. Check that logs, browser storage and guest requests contain no provider or reusable Abra secrets.
- [x] 4.2 Run a disposable browser journey with real Dex: Bob continues Alice's Payments work, Carol cannot discover or act on it, and an Alice-to-Carol switch clears previous data and connections. Show Bob's concurrent preview survives Alice's logout, group removal takes effect at fresh login or existing session expiry, and ordinary login/browsing succeeds with AX stopped. Retain sanitized reproduction steps and evidence.
- [x] 4.3 Rebuild the web app for browser tests, run the focused integration scenarios and finish with passing `pnpm check` and `pnpm test:all`. Verify the single-operator path in the same revision.
