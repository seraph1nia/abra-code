# Simplify actor assignments and OpenCode connections

## Outcome

An issue keeps one writer workspace through Explore, planning, Apply and authorized repair. Abra can restart, answer a browser request or publish the reviewed commit using one durable account of which actor and session own each operation. Substrate owns the actor lifecycle. The official OpenCode client owns communication with the server at `/workspace`.

## Scope and choices

- The browser calls Abra. Abra authorizes the issue request and resolves its execution, assignment generation, actor UID and native session. Abra retains approvals, prompt intent, receipts and candidate Git objects. OpenCode retains conversations, messages and tool activity on the actor alongside its checkout and dependencies. The central conversation outlives every worker. Keep the writer UID distinct from the currently assigned role. Verification and read-only Review each get a fresh actor bound to the submitted SHA. [Current routing](../../../packages/runtime/src/sandbox/workers.ts)
- Reuse the authenticated client while its assignment is active. Subscribe before the initial authoritative read. Events signal when to reread native state or the durable Abra report mailbox. Slow periodic reconciliation covers silent notification loss. Close the observer and drain in-flight calls before suspension. The current route uses an actor name and a name-derived credential. Require the transport or receiving service to enforce the intended actor incarnation, including initial native session creation. A UID lookup followed by a name-routed write leaves a race. If identity cannot be enforced, block the write and show recovery. [Substrate connection](../../../packages/runtime/src/sandbox/substrate.ts) · [Worker mailbox](../../../packages/agents/src/worker-mailbox.ts)
- Keep Abra RPC for operations such as handing back a candidate, reporting a scope question and recording a check. Give each retained method a specific request and response schema. Use OpenCode directly for sessions, prompts, observation and native diffs. [Worker protocol](../../../packages/contracts/src/workflow/worker-channel.ts)
- Test whether one actor-local OpenCode location reload after Git import and before the first session makes native issue-base diffs reliable on the pinned server. Delete the custom workspace comparison only if the actual boot sequence passes. Otherwise retain the narrow actor-side Git comparison and document the observed limitation. [Pinned API evidence](../../../docs/supported-apis.md) · [Current diff reader](../../../packages/runtime/src/sandbox/diff.ts)

### One issue from start to delivery

1. The browser asks Abra to start the issue. Abra records the base and provisioning intent, asks Substrate for the writer actor, then records its UID before opening a session.
2. Abra records the role, session and prompt identities, then calls OpenCode over the authenticated actor route. The actor runs the tools and edits its checkout. The next writing role gets a new session on the same server.
3. Work requests go through Abra. For a live diff Abra reads the writer. On pause it retains the last observation before Substrate suspends the actor. On explicit resume Abra reconciles native state before sending further work.
4. The writer hands back a Git candidate. Abra validates its issue and base and retains it in a bare repository. Separate clean actors check and review that SHA. Abra publishes the approved revision, records the actual PR URL and head SHA, and asks Substrate to retire finished actors. Merge needs its own authorization.

## Acceptance

Across the disposable lightweight and full OpenSpec journeys, observe a new file during Apply, pause, inspect the timestamped snapshot and resume. Restart Abra during the run and demonstrate one prompt, the same writer workspace and Apply session, and recovery after a missed event. Prove an old credential or route cannot authorize an operation on a same-name replacement, even when the operation would otherwise succeed. Opening history makes no actor request. Verify independent check and Review receipts, the delivered PR head on the recording forge, separate merge authorization and actor cleanup with host task checkouts disabled. [Verification recipe](../../../docs/verification/README.md)

## Capabilities

- Modified `execution-coordination` — [assignment ownership, observation and worker protocol](specs/execution-coordination/spec.md)
- Modified `work-visibility` — [workspace comparison and retained diff sources](specs/work-visibility/spec.md)
