# Sign in to team-scoped Abra workspaces

## Outcome

Alice and Bob sign in separately and collaborate in Payments. Carol signs in to Search. Each team gets its own Abra conversation, repositories, work graph and evidence. This opt-in, loopback pilot demonstrates isolation between web users on a trusted host. The existing single-operator launch remains the default.

## Scope and choices

- Seed three development accounts with bcrypt password hashes and two groups in Dex v2.46.1 under an optional Compose profile. Configure the issuer, client, exact callback and group-to-workspace mapping. Give Abra and Dex distinct hostnames because cookies cross ports. [Compose](../../../compose.yaml) · [Dex static account configuration](https://github.com/dexidp/dex/blob/v2.46.1/cmd/dex/config.go#L195-L220)
- Use the existing Effect HTTP server and a server-side `openid-client` v6 confidential client. Use authorization code flow with S256 PKCE, state, nonce and explicit ID-token signature checks. Abra keeps opaque, revocable 30-minute browser sessions in private SQLite storage. Dex tokens are discarded after login. [OIDC client](https://github.com/panva/openid-client) · [Signature checks](https://github.com/panva/openid-client/blob/main/docs/functions/enableNonRepudiationChecks.md)
- **Same-site callback exception.** Allow same-site and cross-site top-level GET returns to the exact registered callback after Host/path checks. Complete only a matching browser-bound login transaction. Preserve exact Origin checks on mutations and the existing fetch-metadata guard everywhere else. [Current guard](../../../packages/runtime/src/web/server.ts)
- Resolve exactly one team before selecting its controller home, OpenCode service/session, feed and runner. Team web mode must fail closed for unmapped or ambiguous membership and unavailable team services. Authorize the separate preview HTTP/WebSocket listener and bind its grants to the browser session. Keep AX operations under the existing controller identity and custody rules. Cluster tenancy, remote deployment and database migration are separate changes. [Web bootstrap](../../../packages/runtime/src/cli/web.ts) · [Web routes](../../../packages/runtime/src/web/server.ts) · [Preview gateway](../../../packages/runtime/src/sandbox/preview-gateway.ts)

## Acceptance

Bob finds Alice's issue and continues its conversation. Carol sees neither through search, pasted links, chat reconnects or previews and cannot act on Payments approvals. Switching from Alice to Carol in one tab clears Alice's local state and closes her observers and previews. Bob’s connection to the same preview stays usable, and the guest receives no session or preview credential. Login and browsing work with AX stopped. A real Dex callback succeeds while a cross-site mutation still fails.

## Capabilities

- New [team-workspace-access](specs/team-workspace-access/spec.md) covers login, revocable sessions and end-to-end group-scoped web access.
