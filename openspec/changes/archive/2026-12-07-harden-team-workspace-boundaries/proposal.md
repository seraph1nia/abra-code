# Make team workspace isolation hold through configuration changes and browser use

## Outcome

Team members reach a controller whose running configuration has passed isolation checks. Alice and Bob can follow shared Payments links, use an app with its own login in Preview, and sign out independently.

## Scope and choices

1. Each controller validates its own effective configuration before opening resources and before applying repository declarations. Only the web listener knows both teams. Before serving or reconnecting, it checks the live controller identities and compares the team homes, reserved memory paths and notebook origins for conflicts. This replaces its separate read of each home’s default YAML. [Bootstrap](../../../packages/runtime/src/opencode/bootstrap.ts) · [Config apply](../../../packages/runtime/src/config/application.ts) · [Web installation](../../../packages/runtime/src/web/team-installation.ts)
2. Give enabled Basic Memory a dedicated sibling directory derived from the canonical team home, such as `payments.memory` beside `payments`. Reserve it for that team and keep it outside controller homes and registered checkouts. Memory stays optional. [Provider path checks](../../../packages/runtime/src/memory/provider.ts) · [Pilot setup](../../../examples/team-web/README.md)
3. Give each team session store one web listener owner, including when a second process uses another port or manifest. Acquire ownership for all configured teams before serving. Process exit releases ownership. The controller’s preview gateway continues to share session storage for revocation. [File locks](../../../packages/runtime/src/storage/lock.ts) · [Web observers](../../../packages/runtime/src/web/team-access.ts)
4. Preserve guest application cookies on authorized preview HTTP requests and WebSocket upgrades. Keep Abra credentials and provider authorization out of the guest. [Preview gateway](../../../packages/runtime/src/sandbox/preview-gateway.ts)
5. Preserve an authenticated deep link when the browser opens a fresh tab for the same session. Keep the existing reset on an identity change. [Session bootstrap](../../../apps/web/public/assets/team-session.js)

## Acceptance

A controller started with an alternate config enforces its actual data boundaries. An invalid apply leaves earlier registrations intact. A Payments memory note survives restart and stays private to Payments. A competing listener fails before serving, and a replacement starts after the owner exits. A guest receives its own session cookie on HTTP and WebSocket traffic. Bob opens Alice’s issue link in a fresh tab at the requested destination. Alice’s logout closes her observers and a subsequent Carol sign-in clears Alice’s draft.

## Capabilities

Add team-specific requirements to [`team-workspace-access`](specs/team-workspace-access/spec.md), building on the [existing pilot delta](../add-oidc-team-workspaces/specs/team-workspace-access/spec.md). The single-operator launch and existing OIDC exchange keep their current contracts.
