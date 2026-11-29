# Tasks

## 1. Establish the native preview boundary

- [ ] 1.1 Retain a focused baseline and pinned-native probe showing non-default-port HTTP, streamed responses and WebSocket forwarding, including reused CONNECT traffic and native wake behavior. Record the supported authority/origin behavior and external actor-mutation limitation in `docs/supported-apis.md` before enabling the viewer.

  Optional hint: [Pinned port-forward demo](https://github.com/agent-substrate/substrate/blob/v1.0.1/demos/counter/README.md#reaching-a-non-default-port) and [ingress implementation](https://github.com/agent-substrate/substrate/blob/v1.0.1/cmd/atenet/internal/router/ingress/ingress.go) show arbitrary-port routing and per-request resumption. The comment in [actor-connection.ts](../../../packages/runtime/src/sandbox/actor-connection.ts) is not evidence that a router CONNECT pins an actor UID.

## 2. Expose only the captured issue app

- [ ] 2.1 Accept and document one optional repository preview port, reject invalid/reserved/multiple ports, preserve old configurations, and demonstrate that configuration edits affect subsequent executions without retargeting active work.
- [ ] 2.2 Give eligible issues separate loopback preview hostnames mapped only to their current writer and captured port through native Substrate ingress. Demonstrate independent same-port apps, rejected unknown hosts/routing overrides, and absence of infrastructure credentials in browser responses and app requests, as required by the proposal's native-transport choice.
- [ ] 2.3 Demonstrate root-relative assets, deep links, forms/app methods, streamed responses, redirects, cookies and WebSocket hot reload through the mapped app origin. Preserve public authority and origin, bound connection setup and admission, and keep preview behavior separate from Abra's API method/body restrictions.

  Optional hint: [server.ts](../../../packages/runtime/src/web/server.ts) currently enforces an exact loopback Host, same-origin API requests, three HTTP methods, a small body limit and `frame-src 'self'`. A dedicated preview listener avoids weakening those API rules; the proposal chooses a minimal ephemeral gateway rather than persisted tunnel sessions.

## 3. Preserve lifecycle authority

- [ ] 3.1 Gate new HTTP requests, connection attempts and upgrades with current generation/UID/running eligibility; revoke and drain them before Abra-managed stop, assignment handoff, replacement and retirement. Demonstrate CONNECT racing with pause plus repeated old-URL requests without actor wake, while unrelated previews remain usable.
- [ ] 3.2 Demonstrate freshly validated addresses after explicit resume and controller restart, rejected detected external UID/state drift, bounded stop/shutdown with a stalled server, and released owned network resources. Preserve an honest recovery state rather than routing to historical, verifier or Review actors.

  Optional hint: [workers.ts](../../../packages/runtime/src/sandbox/workers.ts) closes and drains assignment work before suspension. Preview ownership must participate in controller lifecycle ordering rather than rely solely on browser unmount or periodic status refresh. The guarantee covers Abra-managed transitions; native ingress cannot atomically exclude concurrent external suspension/recreation.

## 4. Embed the preview in issue inspection

- [ ] 4.1 Provide a lazy Preview tab in both issue inspector layouts with a titled sandboxed iframe, reload and external-opening actions. Demonstrate app scripts/forms/storage, chat draft preservation, desktop/narrow-screen navigation, no implicit server launch or controller resume, and no worker input on viewer actions.
- [ ] 4.2 Demonstrate separate Abra/preview/peer DOM, cookie and storage access, narrowly permitted frame origins, unchanged report-export isolation and API mutation guards. Show configuration/lifecycle/transport unavailability and a persistent external-opening fallback without treating iframe load events as proof of rendering or stripping app frame policy.

  Optional hint: [inspector.tsx](../../../apps/web/src/inspector.tsx) has separate full-inspector and task-page tab lists; [navigation.ts](../../../apps/web/src/navigation.ts) and [resource contracts](../../../packages/contracts/src/web/resources.ts) carry issue section selection. [Iframe documentation](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe#error_and_load_event_behavior) explains why load/error events cannot establish embedding success.

## 5. Verify the supported journey and document operation

- [ ] 5.1 Add focused configuration, gateway/lifecycle and browser regressions for the specification's failure and isolation boundaries. Run a disposable pinned-native/browser journey with four simultaneous actor apps on port 3000, actual hot reload, pause/racing CONNECT, explicit resume, restart and detected replacement. Retain reproduction steps, snapshots, screenshots and cleanup evidence; a pool with fewer than four available actors must be reported as insufficient evidence.
- [ ] 5.2 Document preview configuration, server startup/bind address, allowed-host/HMR setup, single-port and iframe compatibility limits, local-only access, capacity needs and external actor-mutation recovery. Complete `pnpm check` and `pnpm test:all` on the finished implementation, plus the relevant native journey, and record results and any unavailable acceptance evidence.

  Optional hint: Reuse the [testing skill](../../../.agents/skills/testing/SKILL.md), [verification recipe](../../../docs/verification/README.md) and existing [actor transport probes](../../../packages/runtime/tests/extended/actor-connection.test.ts). The default [local pool](../../../docs/verification/sandbox-lightweight.md) has one slot; provision disposable test capacity explicitly. Keep temporary repositories private, never push to user remotes, and close only task-owned browser sessions.

Plan review: Can a simpler implementation satisfy every accepted constraint and still earn each checkbox? Prefer one ephemeral gateway and existing controller lifecycle ownership; no generic tunnel manager, persisted preview-session store, automatic port discovery or dev-server process manager is required.
