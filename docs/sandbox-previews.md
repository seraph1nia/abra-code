# Preview a sandbox app

Add one optional port to the repository's personal configuration:

```yaml
coding_execution:
  mode: ax
  state_directory: /private/qualified-ax-installation
  installation_uid: 00000000-0000-4000-8000-000000000001
  atespace: abra-lightweight
  workspace: abra-workspace-v1
  gateway: abra-model-v1
  access_boundary: isolated-installation
  ax_port: 18446
  preview_port: 3000
```

Ports must be integers from 1 through 65535. Ports 80, 4096 and 8099 are reserved for the AX runner,
OpenCode control service and Task metadata. Arrays and additional port declarations are rejected.
Missing configuration preserves existing work behavior and allocates no route.
New executions capture this configuration; changing it to 4000 affects subsequent
work while an execution that captured 3000 retains 3000.

Start the app through the existing development shell in the writer sandbox. For
example, a Vite app can run `pnpm dev --host 0.0.0.0 --port 3000 --strictPort`.
Bind to a reachable interface, not just actor loopback. Preview never starts a
server, submits agent input, changes issue status or resumes a stopped actor.
Both issue inspector layouts provide **Preview**, **Reload app** and **Open in
browser**. Leaving Preview releases the iframe while native work keeps running.

The controller maps an unpredictable, per-preview `.localhost` hostname to the
current writer through authenticated Substrate CONNECT. The loopback gateway
serves each app at `/`, with root assets, deep links, normal HTTP methods,
streaming and WebSocket upgrades. Four actors may all listen on 3000 without
host-port collisions. Each needs an available worker slot: the default local
verification pool has only one. Use disposable capacity for four-app acceptance.

Allow the generated hostname in your dev server's trusted-host configuration and
use the preview's public host/port for hot reload. Prefer same-origin WebSocket
URLs. If your framework requires explicit HMR configuration, use its installed
version's public client host/port options. Do not disable host checks globally.
The controller preserves public Host and Origin and does not rewrite application
HTML, redirects or source code. Absolute `localhost` backend URLs and separate
API ports need your app's single-port development proxy or equivalent setup.

App scripts, forms and their own storage run in a separate origin. A trusted
same-origin frame wrapper permits only the validated app origin; the app iframe
allows scripts, forms and its own origin, with top-level navigation restricted.
Abra's API origin guards and retained report export's opaque sandbox stay in
place. Restrictive app frame headers, authentication and browser cookie rules
may prevent embedding. The iframe is cross-site: ordinary `SameSite=Lax` cookies
are unavailable there. The Chromium acceptance app uses host-only
`SameSite=None; Secure; Partitioned` cookies (loopback is treated as trustworthy).
Configure compatible development cookies when your app needs iframe sessions;
browser support and policy still apply. Use **Open in browser** for first-party
login and other incompatible cookie setups; Abra preserves
the app's frame policy. An iframe load event never proves successful rendering.
The status distinguishes a validated writer route from an observed app render;
a failed app request displays an unavailable response with retry guidance.

Abra revokes the writer's address and closes pending HTTP/WebSocket traffic
before its own pause, handoff or retirement. Old addresses cannot resume paused
work. Explicit resume and controller restart require fresh validation and a new
address; refresh Preview after resuming. Verifier, Review and historical actors
are never exposed. A detected UID/state mismatch fails closed. Check the actor,
reconcile the retained assignment and retry rather than retargeting a replacement.

Native ingress routes by actor name and may resume it on each inner HTTP request,
including a reused CONNECT. It cannot atomically exclude an administrator
concurrently suspending or recreating the actor outside Abra after preflight.
The no-wake guarantee covers Abra-managed lifecycle transitions. Coordinate
external maintenance with the controller and reacquire previews afterward.

This release supports the existing local HTTP workspace only. The gateway binds
to loopback and keeps infrastructure credentials on the controller. Public
sharing and a hosted HTTPS parent require a separate deployment design. The
router port forward must use the CONNECT listener at service port 8444; forwarding
the regular HTTPS listener at 443 produces CONNECT 404. See [native API evidence](supported-apis.md#substrate-application-previews-v101)
and the [local verification recipe](verification/sandbox-lightweight.md).
