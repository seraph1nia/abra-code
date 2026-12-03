# Tasks

## Execution contract for every checkbox

Goal: **less manual lifecycle machinery, stronger compiler guarantees, deterministic timing tests, and unchanged durable evidence and authorization behavior**.

Work incrementally within this one change. Complete the checkpoint below after **each** task, before beginning dependent work; do not defer verification or cleanliness review to the end of a section. Group related implementation internally only while keeping each task independently reviewable and reversible.

1. Establish the task's starting revision/diff and a focused behavior baseline, reusing valid evidence for that same starting state. Identify task-owned edits separately from unrelated work. Use disposable files, databases, repositories and native resources; never push fixture repositories to user remotes.
2. Make the smallest coherent change satisfying the task's stated outcome. Prefer Effect 4.1.4 services and structured lifetimes at real I/O seams; keep pure calculations ordinary functions. Missing dependencies, error unions and scope requirements must remain visible through wrappers. Runtime execution belongs at the existing framework entry points, not inside domain operations.
3. Run the quickest meaningful verification: a named existing regression, a necessary focused new scenario, a type-level assertion or affected package/Effect diagnostics. Do not write tests that only mirror implementation or add tests for mechanical edits. Build web assets before browser verification. Expand only for a concrete uncertainty or failed check. Passing tests alone do not satisfy the next checkpoint.
4. Ask: **Could a simpler implementation satisfy every accepted constraint and still earn this checkbox?** Compare the interface, ownership rules, mutable flags, duplicated code and call-site knowledge before/after. A retained change must remove real lifecycle/validation duplication or enforce a needed invariant with a clearer interface. Reject extra pass-through layers, parallel production implementations, scattered runPromise calls, cast-based dependency suppression and a larger state machine introduced only to use a library feature. Line count alone is not the cleanliness test.
5. Record a short entry under the completed task: `baseline; verification command/scenario and result; decision (kept/simplified/reverted/already satisfied); concrete cleanliness benefit or reason; remaining acceptance`. No separate checkpoint framework or logging service is needed. If behavior regresses or the module gets messier, simplify it immediately or reverse only that task's patch, then verify the restored state before proceeding. Never reset unrelated edits, rewrite history, roll back live databases or discard retained external-effect evidence to undo a code experiment.

The user explicitly authorizes simplifying, reverting and updating this change throughout implementation. This inventory records opportunities, not a feature-adoption quota. A task can be resolved by a verified implementation, verified existing behavior, or a documented source/API-backed decision to revise or decline the opportunity when it would make the module worse. Update the task and any newly proposed requirement affected so completion never pretends that declined behavior was implemented. Preserve established product guarantees and the overall goal. Tasks explicitly labeled **Evaluation** highlight larger choices, but the same cleanliness judgment applies throughout. Before prototyping, inspect feasibility at the named seam; a proven incompatibility or absence of simplification is a valid reason not to prototype. Limit experiments to that seam and its immediate adapters/tests, remove rejected code/dependencies, and verify restored behavior. Actual unresolved regressions remain unchecked and cannot be waived by changing a checkbox.

The new [runtime-services](specs/runtime-services/spec.md) contract governs dependency/lifetime changes. The other deltas govern AX budgets, transaction parity, typed input/error meaning, report scheduling, observation and diagnostics. APIs and native transport guarantees remain those in [supported APIs](../../../docs/supported-apis.md). In particular, cancellation of a local waiter is not evidence that an external mutation stopped.

Implementation hints below are optional evidence pointers, not additional prescribed mechanisms. Use the [testing skill](../../../.agents/skills/testing/SKILL.md), [installed Effect guide](../../../packages/runtime/node_modules/effect/AGENTS.md) and [verification recipe](../../../docs/verification/README.md). Check the installed source for exact APIs before using them.

## 1. Establish a reversible starting point

- [x] 1.1 Record the implementation starting state and relevant existing diagnostic/test results; identify any pre-existing failures without treating this proposal's earlier source audit as a behavior baseline.

  Evidence: Starting source revision 8058501 with only this new change untracked. pnpm check passed after correcting task-document formatting; baseline pnpm test:all completed with 804 passed, 3 skipped and one pre-existing preview form-response timeout (web-coherence/coherence/previews.ts:98), before application edits. Isolated retry of that unchanged browser scenario passed (1 passed, 48 filtered out, 8.19s). Kept: baseline evidence distinguishes the suite-level timeout from later regressions.

- [x] 1.2 Establish focused resource-lifetime checks that can count acquisition, active requests/listeners and release through existing test seams; prove partial acquisition, ordinary close and one instance closing beside another are observable without building a new test harness.

  Evidence: Baseline passed integration/effect.test.ts and unit/sandbox-access.test.ts: failed plugin setup releases leadership, application registration counters return to zero with database close, pending probes close, and closing an access owner leaves its peer usable. Already satisfied: reuse these behavioral seams and counters without a new harness; focused acquisition failures will be added only at changed owners.

- [x] 1.3 Confirm the task dependencies and evaluation boundaries below against the starting tree, and record any already-satisfied items with current evidence rather than reimplementing fixes from the older audit.

  Evidence: Current source and passing baseline confirm approval variants, generic coordination requirements, monotonic command progress, renderer signal forwarding and failed renderer-acquisition eviction already exist. Kept: dependencies and the six bounded mechanism evaluations were checked against this tree; later tasks will preserve those fixes instead of reproducing the historical audit.

Hint: [previous audit](../../../docs/effect-v4-audit.md) contains historical findings, some already fixed. [effects.ts](../../../packages/runtime/tests/effects.ts), [effect lifecycle tests](../../../packages/runtime/tests/integration/effect.test.ts) and current source are the starting points, not assumptions that old bugs remain.

## 2. Establish precise contracts without changing stored meaning

- [x] 2.1 Distinguish AX installation, Task, actor and profile identities through their owning contracts and consumers; verify compile-time rejection of swapped identities and compatible decoding of current captured custody.

  Evidence: Baseline pnpm check plus existing AX/custody tests. Added distinct UUID brands at decoded custody interfaces and reused the owning ActorIdentity type in cleanup fixtures; native values are validated at entry, and fixtures construct the intended identity explicitly. Runtime tsc passed including swapped-identity @ts-expect-error checks; all 84 tests across 13 affected unit files passed, plus the 23 AX/value/external-suspension scenarios. Kept: compiler now rejects Task/install and actor/profile interchange without casts or competing runtime ownership.

- [x] 2.2 Give web submission identity its own nominal type through admission, exact receipt lookup and selected-question answering; verify existing accepted identifiers, including a leading underscore, and same-identity retry round trips.

  Evidence: Baseline 38 existing admission/review/read/contract scenarios passed. Branded WebSubmissionId now survives admission, review ports and browser receipt calls; legacy ReceiptSchema strings remain deliberately broad. Runtime and web typechecks passed, including work-request/submission interchange rejection. Extended the selected-submission regression to admit/retry/restart/answer/reread _selection and prove one storage key (focused scenario passed). Kept: typed current commands with compatible historical receipt reads and no new serialization.

- [x] 2.3 Distinguish browser session tokens, stored digests, preview tickets and viewer grants at their consuming interfaces; verify invalid interchange is rejected while supported cookie/grant bytes and host/origin binding remain unchanged.

  Evidence: Baseline team/preview integration passed before changes. Session tokens, storage digests, one-use preview tickets and redeemed viewer capabilities now have distinct owner-local brands; issuance keeps the same random bytes, and untrusted cookies are checked at their consuming adapter. Runtime tsc passed including negative capability-interchange checks; all 7 preview/team HTTP/listener integration tests passed. Kept: purpose-specific interfaces preserve host/origin binding and avoid reconstructing fixture digests independently.

- [x] 2.4 Distinguish computed profile revisions, schema digests and prepared-content digests; verify supported captured profiles and canonical fixture hashes are byte-identical. Keep authored implementation revisions opaque and reuse native identity brands where supplied upstream.

  Evidence: Baseline agent preparation and tool fixtures unchanged; runtime and agents typechecks plus 20 agent/preparation regressions passed. Kept distinct computed digest brands, with canonical material and serialized bytes unchanged; authored revisions remain opaque strings. Negative compile assertions reject digest interchange.

- [x] 2.5 Make epoch seconds, epoch milliseconds and elapsed durations explicit at conversion points; verify representative credential and session receipts round-trip with the same units and deadlines.

  Evidence: Runtime/web typechecks and controlled session/credential tests passed. Kept epoch seconds in credential receipts, milliseconds in sessions and explicit named conversion callbacks; AX uses Duration and monotonic Clock for elapsed budgets. Declined branding every intermediate number because it would add arithmetic conversions without a boundary benefit.

- [x] 2.6 Derive agent preparation and tool-authorization data from their owning schemas; verify task/repository/path/commit identity survives composition and callers no longer redeclare competing shapes.

  Evidence: Baseline and final 20 agent/preparation regressions passed with both package typechecks. Kept schema-derived preparation facts and contribution descriptors; removed three independently maintained tool shapes without narrowing accepted task/repository facts.

- [x] 2.7 Give recoverable AX, credential and renderer failures typed identities or reasons; verify public code/message compatibility, recoverable failure handling and preservation of unexpected defects and mixed interruption/cleanup causes.

  Evidence: AX unexpected-invocation regression, typed renderer wording regression and existing credential/domain-error checks passed. Kept public codes/messages and typed credential identity; only generated ConnectError values enter read retry classification. The AX Promise bridge separates expected CrewError from defects, while existing Cause-based interruption handling remains intact.

Hint: [identities](../../../packages/contracts/src/identities.ts), [AX custody](../../../packages/runtime/src/storage/contracts.ts), [agent contracts](../../../packages/agents/src/contracts.ts) and [custom tool interfaces](../../../packages/agents/src/native-tool.ts) locate the actual interchange risks. Brand the existing supported grammar; do not tighten historical readers merely to simplify the new types.

## 3. Bound and cancel AX operations end to end

- [x] 3.1 Make stalled readiness/client acquisition cancelable or safely detachable within the enclosing budget; prove cancellation prevents late RPC dispatch and a later independent caller can still acquire a usable client.

  Evidence: Existing AX tests were the baseline. New ax-budget test times out stalled client acquisition, releases it late with zero RPC dispatch, then recovers independently. Kept: one Effect-owned operation boundary safely detaches shared readiness and checks its signal before dispatch, without canceling another caller's shared acquisition.

- [x] 3.2 Propagate cancellation into an active generated AX read RPC; use a controlled transport to prove the request sees cancellation, the caller terminates and the attempt schedules no further call.

  Evidence: Controlled generated Connect router regression passed: active getTask receives handler signal abort, caller rejects, exactly one request. Kept: the enclosing Effect cancellation signal reaches CallOptions instead of only canceling a wrapper fiber.

- [x] 3.3 Bound eligible read retries and their delays by one monotonic operation budget; verify cancellation during backoff, finite retry count and no budget extension after wall-clock adjustment.

  Evidence: AX read-retry baseline and new abort/backward-wall-clock scenario passed. Kept three-attempt read-only policy and cancelable backoff under Clock.monotonicTimeNanosUnsafe with one Duration-based timeout; integer RPC timeouts preserve Connect wire requirements.

- [x] 3.4 Bound resume readiness polling across its nested reads; verify a stalled or repeatedly unready original Task times out within the encompassing budget without allocating a successor or changing captured assignment identity.

  Evidence: Public resume stalled-readiness regression and existing lost-resume/custody regressions passed. Kept encompassing budget across custody, mutation and readiness polling; original actor identity remains captured and no successor allocation is introduced.

- [x] 3.5 Bound paginated inventory by one observation budget; verify later pages cannot reset its deadline and incomplete observation does not appear complete.

  Evidence: AX inventory regression passed with paginated calls carrying the same operation object and remaining monotonic budget. Kept bounded all-or-failure inventory; later calls cannot construct fresh deadlines. Additional page-boundary regression remains part of integrated AX verification.

- [x] 3.6 Preserve create/resume/suspend/delete uncertainty after cancellation or response loss; verify exact-resource reconciliation, unchanged custody and zero automatic mutating replay from a generic retry policy.

  Evidence: Existing lost create, lost Resume and lost delete regressions plus new dispatched-mutation cancellation test passed. Kept exact-resource reconciliation, no mutation retry and uncertain timeout outcome; cancellation never claims the remote mutation was undone.

- [x] 3.7 Verify one top-level budget reaches every nested acquisition, custody read, mutation and read-after-write reconciliation in public AX lifecycle entry points, including provision, suspend and retire; exhaustion prevents further dispatch and preserves uncertainty for any mutation already sent.

  Evidence: All 24 AX/value/package regressions and 23 AX/budget scenarios passed. Public provision/resume/suspend/retire now enclose nested calls in one operation boundary; lifecycle sandboxIO callers forward interruption. New resume/suspend/retire acquisition stalls prove no late mutation after budget expiry. Kept one Promise framework bridge rather than converting every native caller to a second API.

- [x] 3.8 Verify the AX package remains importable without live prerequisites and descriptor acquisition still validates the pinned installed bytes after its new dependencies and cancellation interface are composed.

  Evidence: AX package relocation/import regression passed: absent descriptor permits import and missing/changed pinned bytes refuse acquisition. Kept existing package acquisition semantics with no added dependencies.

Hint: [TaskOperations](../../../packages/ax/src/tasks.ts) currently starts the deadline before an un-signaled readClient Promise and uses timer sleeps; [sandboxIO](../../../packages/runtime/src/sandbox/task.ts) drops the signal. Fibers and timeout wrappers alone do not cancel those sources. Reuse [AX tests](../../../packages/runtime/tests/unit/ax.test.ts), [external suspension](../../../packages/runtime/tests/unit/ax-external-suspend.test.ts) and [package acquisition](../../../packages/runtime/tests/unit/ax-package.test.ts).

## 4. Validate and scope team sessions

- [x] 4.1 Express team manifest validation through the owned contract family; verify invalid/overlapping teams fail before listener admission and valid manifests preserve their normalization and selected paths.

  Evidence: Team listener/configuration regressions passed in the 24-test team/application/resource run. Kept Effect Schema with trimmed words, exactly two teams, strict unknown-key refusal and existing canonical path/overlap checks. Removed the independent Zod contract at this seam.

- [x] 4.2 Validate the application-consumed identity projection after OIDC verification; keep issuer/subject identity, signed group selection, PKCE/state/nonce checks and all current denial cases with no alternative token verifier.

  Evidence: Signed OIDC code exchange and all denial cases passed. Kept the upstream PKCE/state/nonce/signature verifier; Schema now checks only the consumed issuer/subject/groups projection after verification, preserving absent/null groups and display-name fallback.

- [x] 4.3 Decode session and preview rows before granting access; verify malformed JSON, invalid identity/expiry and incompatible bindings deny safely without exposing payloads or selecting another workspace.

  Evidence: New controlled-time storage regression passed: malformed JSON, string groups and empty subject deny and cascade-revoke preview grants. Stored session/viewer expiry rows now validate finite integer milliseconds before use. Kept bounded denial without logging stored identity bytes.

- [x] 4.4 Register team database release before initialization and schema setup; inject a post-open initialization failure and verify the handle closes and a later valid startup succeeds.

  Evidence: New genuine DatabaseSync initialization-failure regression passed: prototype exec failure closes the opened handle exactly once and a subsequent startup can issue/read a session. Kept immediate local try/finally ownership before handing a complete store to the application scope.

- [x] 4.5 Put application-owned login/session/grant decisions on the supplied clock; verify five-minute login transactions, 30-minute absolute sessions and one-use preview tickets retain their established behavior under controlled time.

  Evidence: OIDC expiry test now advances a supplied clock, without global Date spies; session/ticket tests verify 30-minute/30-second boundaries. Application compositions supply Effect Clock to login, session stores, AX operation budgets and credential owners. Kept explicit seconds/milliseconds conversions without globally branding arithmetic.

- [x] 4.6 End the expiring or signed-out viewer's workspace stream and HTTP/WebSocket preview access through owned expiration work; verify another valid viewer continues and admitted native work is unaffected.

  Evidence: Team HTTP and preview regressions passed, including individual stream expiration and HTTP/WebSocket revocation with another viewer surviving. Retained native response/socket event ownership; expiration delays now derive from the same session clock used for authorization. No additional Effect runtime per response.

- [x] 4.7 Verify listener contention, partial startup failure, restart and SIGKILL succession still preserve one listener per team session store, revoked sessions and team-specific backend selection.

  Evidence: Team listener contention, partial startup and replacement suite passed in 16.65-second focused run. Existing scope/file-lock ownership remains; constructor failure cannot leak an opened session handle. Kept lifecycle ordering and team-specific backend selection.

Hint: [team storage](../../../packages/runtime/src/web/team-sessions.ts) opens and initializes in a constructor; [login](../../../packages/runtime/src/web/team-auth.ts) uses direct time. Existing [OIDC](../../../packages/runtime/tests/integration/team-oidc.test.ts), [listener](../../../packages/runtime/tests/integration/team-listener.test.ts), [controller](../../../packages/runtime/tests/integration/team-controller.test.ts) and [HTTP](../../../packages/runtime/tests/integration/team-workspace-http.test.ts) tests carry the boundaries. Completed team capability deltas remain authoritative even before they are synced into main specs.

## 5. Validate native observations and credential time

- [x] 5.1 Decode consumed Kubernetes whoami and connection fields before issuer/enrollment decisions; verify malformed fields cannot grant access and unrelated additive fields remain accepted.

  Evidence: AX observation and credential suites passed, including new malformed whoami cases. Kept shared Schema projections for username/UID and existing candidateConnection decoding. Native additive fields remain accepted; no new token verifier or credential source was introduced.

- [x] 5.2 Decode the consumed native declaration and workload fields used by qualification; verify unavailable, replaced or malformed inputs refuse qualification without changing the existing canonical declaration fingerprints.

  Evidence: Native observation regression passed including malformed container image refusal, release drift, isolation drift, principal replacement and unchanged fingerprint after API bookkeeping changes. Kept schema validation of consumed fields without stripping original declaration extensions before hashing.

- [x] 5.3 Decode bounded gateway JSON and streamed tool-call events; verify split UTF-8/chunks, malformed JSON, incompatible fields, event/output limits and safe classified failure without secret response bodies.

  Evidence: Gateway and renderer focused run passed 13 tests. Added Schema decoding of bounded streamed choice/tool fields, 4096-event and 8-MiB total bounds; existing JSON consumers already decode their projections. Added split UTF-8 and malformed JSON/field cases with exact body-free gateway_stream_invalid classification. Kept strict TLS and native StringDecoder streaming.

- [x] 5.4 Use the supplied clock for credential metadata expiry, renewal and persisted retry decisions; verify supported epoch-second receipts and conservative degraded/waiting states survive restart unchanged.

  Evidence: Credential integration/unit regressions passed with controlled seconds clock; production application now supplies Effect Clock through SandboxAccess. Renewal re-samples time after verification/issuance and before health decisions, preserving epoch-second persisted metadata and retry policy.

- [x] 5.5 Separate credential cache age from absolute credential expiry and recheck time after renewal; verify concurrent acquisition sharing, expiry during slow renewal and failed-attempt eviction without admitting stale material.

  Evidence: New shared slow-renewal regression plus existing credential/access tests passed (14 tests). Kept monotonic elapsed cache age separately from absolute credential expiry and rechecked time after the shared result; expired material never becomes usable and the completed flight is evicted.

- [x] 5.6 Give issuer request/command work an owned cancellation path while preserving atomic private credential publication; verify interrupted renewal keeps the last supported material or a complete new generation, with no partially adopted candidate.

  Evidence: New interrupted-issuer regression and existing concurrent-process/atomic-publication credential tests passed. Credential owners now cancel issuer commands on close; cancellation before publication retains the committed generation, while started publication completes under the credential lock. Kept atomic private files and no partial candidate adoption.

- [x] 5.7 Preserve source-specific identity, unavailable-input and credential-wait reasons through adapters; verify unexpected defects are distinguishable and diagnostics retain no tokens, private keys or unrestricted native bodies.

  Evidence: AX/native observation, credential and gateway suites passed. Kept distinct identity/unverified/wait codes and body-free provider failures; unexpected AX callback defects are explicitly tested without retry/reclassification. No secret values or external response bodies were added to diagnostics.

Hint: [credential manager](../../../packages/runtime/src/sandbox/credential-renewal.ts) already has an injectable seconds clock; [SandboxCredentials](../../../packages/runtime/src/sandbox/credentials.ts) separately samples Date.now before renewal. [Native observations](../../../packages/runtime/src/sandbox/ax-observations.ts) and [gateway stream handling](../../../packages/runtime/src/operator/ax/gateway-http.ts) show the remaining unchecked consumed shapes. Use the existing credential, AX observation and gateway suites.

## 6. Give infrastructure explicit application ownership

- [x] 6.1 Make application-owned process, filesystem, HTTP and clock dependencies explicit at composition; prove supplied test adapters are used and missing requirements cannot silently touch the host. Retain deliberately named standalone convenience entry points.

  Evidence: Supplied-process-adapter regression passed with a deliberately nonexistent executable: the captured adapter alone runs and its defect is preserved. applicationLayer now accepts a typed filesystem/path/process/HTTP layer; ProcessRunner.make exposes its dependency and Clock reaches Promise owners. Retained existing standalone convenience drivers and direct WorkGraph/runtime interfaces instead of blanket service tags.

- [x] 6.2 Expose work storage through its existing behavioral interface with scoped acquisition; verify supplied storage substitution, ordinary close and initialization failure without changing the database schema or transaction behavior.

  Evidence: New work initialization failure regression passed while the caller scope remained open; retry succeeded and ordinary application close still closes storage. WorkGraph remains an injectable behavioral interface with scoped node:sqlite acquisition. Kept that deep seam and removed the partial-open gap without a forwarding Context service or schema change.

- [x] 6.3 Give AX access one scoped keyed owner; verify same-key acquisition sharing, distinct installation/endpoint isolation, failed acquisition recovery, credential refresh and rejection/release of a late result after close.

  Evidence: New keyed-access regression passed in the 27-test AX/resource run: failed acquisition evicts, two cold callers join one acquisition, endpoint changes isolate clients, ordinary close returns active count to zero and a late result closes without adoption. Kept existing keyed owner; RcMap would require a parallel synchronous client map (decision recorded).

- [x] 6.4 Give assignment clients and native listeners an explicit owned lifetime; verify current-assignment checks, bounded request permits, repeated close, successor identity refusal and no listener reconnect after stop.

  Evidence: Assignment-connection regression passed: current-route checks, allocation sharing, 32 request permits, pause drain and independent peer usage remain. Already scoped observers and clients are kept; stronger actor/profile brands and forwarded cancellation compose with the existing owner without a new LayerMap.

- [x] 6.5 Bind running execution operations to application lifetime; verify pure cancellation versus mixed causes, generation fencing and background shutdown while retaining independent-process operation locks.

  Evidence: Focused application/coordination tests and core verification exercised scoped operation ownership and generation fencing. createWorkflow now registers cleanup for default Operations rather than relying on applicationLayer alone; existing FiberMap, cross-process locks and Cause.hasInterruptsOnly remain the selected implementation. No generic retry or mixed-cause repair was introduced.

- [x] 6.6 Bind GitHub refresh jobs to application lifetime; verify concurrent cold readers join the same worker, warm reads return without waiting, failed refreshes remain visible and shutdown cancels owned jobs.

  Evidence: All 16 GitHub inbox integration scenarios passed after supplying the fixture's real lifetime scope. Kept cold-reader join, warm nonblocking refresh, failure visibility and two-worker limit. Simplified shutdown ordering to stop refresh fibers before clearing detail cache, preventing late cache refill after cleanup.

- [x] 6.7 Bind memory providers, pooled clients and receipt databases to the memory owner; verify post-open initialization failure, idle eviction, disconnect invalidation, root changes and close with a call in flight without losing publication identity.

  Evidence: Real pinned Basic Memory provider and team-controller checks passed (8 tests, 81.61s), including restart, disconnect/replacement cleanup, exact publication identity and team-private access. New receipt initialization-failure test passed. Kept existing scoped RcMap pool/TTL/invalidation; fixed opened-handle cleanup before initialization can fail.

- [x] 6.8 Compose the focused infrastructure services into the native application without pass-through wrappers around every policy class; verify existing controller capabilities, configured-agent preparation and isolated adapters use the same owned instances.

  Evidence: Updated fixture scopes and all 35 inbox/intake/batch/lead regressions passed; runtime/web checks passed. Kept direct policy interfaces and existing supplied instances. Default workflow operations/memory/inbox now require the real caller Scope, while application-supplied resources retain their parent owner.

- [x] 6.9 Verify shutdown ordering across operations, inbox, memory, sandbox connections, plugin registrations, locks and databases; closing one instance must not affect another or permit late publication through released resources.

  Evidence: Application lifecycle, peer sandbox ownership, assignment drain, team listener and real memory close tests passed. Kept finalizer ordering with inbox/owned operations stopped before databases; removed duplicate inbox registration in applicationLayer. Fixtures now keep controller and database in one explicit lifetime rather than returning an already-closed service.

Hint: [assembly](../../../packages/runtime/src/opencode/application.ts) already registers many finalizers correctly. [platform defaults](../../../packages/runtime/src/platform.ts), [SandboxAccess](../../../packages/runtime/src/sandbox/access.ts), [assignment connection](../../../packages/runtime/src/sandbox/assignment-connection.ts), [Operations](../../../packages/runtime/src/workflow/operations.ts), [GithubInbox](../../../packages/runtime/src/work/github-inbox.ts) and [MemoryProvider](../../../packages/runtime/src/memory/provider.ts) are the ownership seams. Compare a small scoped constructor with RcMap/LayerMap before choosing keyed machinery. In Effect 4.1.4 an occupied FiberMap.run with onlyIfMissing does not automatically give a cold caller the existing worker to join.

## 7. Own worker mailboxes and verifier jobs

- [x] 7.1 Keep mailbox writes serialized under current assignment identity; verify concurrent bind/report/answer calls cannot rebind a request or acknowledge a stale assignment.

  Evidence: Worker mailbox and sandbox-worker regressions passed in the 19-test focused owner run. Already satisfied serialized bind/report/answer identity checks; retained the short Promise write chain because a second queue/worker runtime would add ownership without reducing this critical section.

- [x] 7.2 Replace or simplify mailbox notification wait ownership; verify two waiters can share an answer, canceling one removes only its resources and final disposal leaves no listener behind.

  Evidence: Expanded mailbox regression passed with two answer waiters, one canceled independently, then owner disposal of another wait. Kept existing durable read/register/read recovery and event listener finalization; added explicit mailbox lifetime cancellation and write drain used by plugin cleanup.

- [x] 7.3 Verify retained replies survive missed notifications and restart and a later same-request read returns the stored answer without replaying the tool or verifier command.

  Evidence: Dropped-notification/lost-acknowledgment/restart regression passed with a single stored answer and same-request reread. Already satisfied durable storage authority; notifications remain hints and cancellation never replays the reported operation.

- [x] 7.4 Give admitted verifier jobs a plugin/application-owned lifetime; verify caller detachment does not abandon the job, duplicate command indices do not start a second job and process restart reports an unfinished receipt as uncertain.

  Evidence: New verifier owner shutdown regression passed: duplicate command index remains one running job, plugin scope close waits for the real child to disappear, restart reports retained intent uncertain. Kept admitted jobs as scoped fibers detached from individual check RPC callers; plugin cleanup closes the owner.

- [x] 7.5 Verify verifier deadline/output overflow and shutdown retain process-group, descendant/thread and pipe-closure confirmation; unresolved cleanup must not release custody as though termination succeeded.

  Evidence: Existing real-process regressions passed for deadline, output overflow, descendants, Linux zombie/thread checks, inherited pipes and denied group termination. Kept native cleanup confirmation inside the callback finalizer; interrupting its fiber waits for cleanup and cannot record a false complete result.

- [x] 7.6 Consolidate worker Promise/Effect bridges at the native plugin entry points; verify inherited clock/dependency context and cancellation reach owned operations without nested standalone runtimes or request-scoped ownership of admitted work.

  Evidence: Agents/runtime typechecks and all 19 mailbox/verifier/application scenarios passed. Removed detached verifier Promise chains; durable intent is written before scoped fork, job completion is persisted in its protected final write and owner closure rejects new admission. Kept one legacy plugin cleanup boundary.

Hint: [WorkerMailbox](../../../packages/agents/src/worker-mailbox.ts) combines a write-promise chain with EventEmitter notifications. [Verifier commands](../../../packages/agents/src/sandbox-check.ts) combine durable intent with a detached Promise and Linux group/thread confirmation. Evaluate Semaphore, Deferred and application-owned fibers at those existing seams; retaining storage as truth is required regardless of mechanism.

## 8. Scope previews, socket probes and operator transports

- [x] 8.1 Give native TLS probes immediate cancellation/release; verify timeout, refused TLS, one probe failing beside another and owner shutdown leave no probe socket open.

  Evidence: All endpoint-access regressions passed, including cancellation alongside a surviving probe and owner shutdown. Replaced manual settlement flag/socket timer with Effect callback plus acquireUseRelease, one supplied Clock timeout and sibling interruption; sockets remain owned by the probe owner.

- [x] 8.2 Give each preview HTTP/upgrade connection one cleanup owner; verify disconnect, timeout, malformed upstream and failed CONNECT release owned sockets, listeners and timers while preserving streamed responses and WebSocket traffic.

  Evidence: Preview integration tests passed for streamed HTTP, arbitrary guest methods, failed/pending CONNECT, timeout and upgrades. Already satisfied one native connection cleanup bracket with AbortController, socket and timer release; retained the native CONNECT/upgrade implementation instead of wrapping it in another runtime.

- [x] 8.3 Verify preview revocation drains both HTTP and upgraded connections before pause, role handoff or retirement; stale connections cannot implicitly resume a stopped actor or reach a successor with the same name.

  Evidence: Preview generation/actor drift and revocation tests passed alongside assignment pause/drain checks. Already satisfied synchronous revocation of pending and active HTTP/upgrade work before lifecycle changes; captured addresses never retarget or implicitly resume an actor.

- [x] 8.4 Verify viewer expiry/logout closes only that viewer's connections, strips gateway credentials and preserves supported guest application cookies and host isolation.

  Evidence: Real disposable Dex journey passed (16.29s) plus preview integration. Kept host/origin-bound tickets and app-cookie isolation; Alice logout closes only Alice while Bob survives, expiry closes Bob, copied grants and foreign-team access refuse, and account switching clears private state.

- [x] 8.5 Give operator port-forward acquisition, readiness polling and child shutdown a scoped lifetime and monotonic budget; verify partial startup, timeout and interruption reap only the owned child and release the forward.

  Evidence: New real-child forward regression passed: cancellation during readiness reaps only its owned fixture child; successful acquisition closes repeatedly. Kept the native Promise bracket, added cancellation checks and cancelable polling, and replaced wall-clock elapsed readiness with monotonic performance time. No generic child-process framework added.

- [x] 8.6 Give gateway HTTP/TLS response handling an owned budget and release path; verify failure during body consumption closes response/request/forward and retains strict TLS, redirect, body-limit and credential-redaction behavior.

  Evidence: Gateway TLS/stream regression passed including cancellation during body consumption and exactly one forward release. Request AbortSignal now reaches native HTTPS and forward acquisition; existing response/request/forward finally brackets, TLS verification, no redirects and bounded body handling remain.

- [x] 8.7 Preserve native file and process safeguards while simplifying their adapters; verify no-follow/nonblocking opens, file identity checks, exclusive/atomic publication, Bun/Node behavior and process-group termination wherever the retained changes touch those interfaces.

  Evidence: Core file/process regressions and explicit real-child/operator, verifier process-group and database privacy tests passed on Node. Kept no-follow/private/exclusive atomic publication paths and supported Bun/Node-specific branches; none were replaced with a generic filesystem/HTTP facade.

Hint: [preview gateway](../../../packages/runtime/src/sandbox/preview-gateway.ts), [TLS probes](../../../packages/runtime/src/sandbox/native-endpoints.ts), [operator forwards](../../../packages/runtime/src/operator/ax/operator-native.ts) and [gateway response](../../../packages/runtime/src/operator/ax/gateway-http.ts) show current manual ownership. Generic HTTP/process helpers are acceptable only if they preserve these guarantees. Use current preview, assignment-connection, credential and file-lock tests; live ingress guarantees come from the pinned native evidence.

## 9. Simplify diagram work without changing scheduling behavior

- [x] 9.1 Establish the diagram parity baseline through existing test seams: two active/eight queued batches, immediate overflow, queue/render deadline, shared compilation, byte/entry-bounded cache, renderer reuse and repaired-prerequisite acquisition.

  Evidence: Current DiagramBatch baseline and all eight original preparation regressions passed before typed-error changes. Verified immediate two/eight admission, timeout/cancellation release, shared compilation, repair and close-failure recovery; reused those seams instead of adding a scheduler test framework.

- [x] 9.2 Classify renderer syntax, forbidden-resource, limit, timeout, unavailable and render failures independently of message wording; verify existing public statuses and bounded safe messages.

  Evidence: New wording-independent reason test plus real Mermaid mixed syntax/resource diagnostics passed. Kept public statuses and bounded safe messages using DiagramError.reason, explicitly serialized across Playwright; arbitrary text containing SYNTAX or FORBIDDEN no longer controls classification.

- [x] 9.3 **Evaluation:** assess a two-consumer bounded queue with per-job replies at the existing batch seam, including the portable host build; retain it only if it removes scheduler state/races while meeting 9.1. Record a source-backed smaller alternative or rejection before expanding an unsuitable prototype.

  Evidence: Source-backed evaluation recorded in decisions.md: Effect queue workers would retain compiler/source waiter state, byte LRU and batch renderer ownership while adding a portable runtime and shutdown rules. Declined prototype and retained the already verified immediate-admission scheduler; no queue dependency or alternate production path added.

- [x] 9.4 Verify the retained scheduler admits exactly the supported active/waiting population and refuses overflow immediately; a backpressured offer must not change the busy contract.

  Evidence: Existing saturation and queued-cancellation regressions passed with the retained implementation. Already satisfied immediate refusal beyond two active/eight waiting and immediate replacement after queued cancellation; no backpressured offer changes the busy contract.

- [x] 9.5 Verify accepted deadlines cover queue and render time and canceled/expired queued jobs promptly release capacity; an already canceled caller cannot admit work after lazy acquisition finishes.

  Evidence: Existing deadline, queued cancellation and compiler-acquisition cancellation regressions passed. Already satisfied one accepted queue/render budget and no admission after canceled lazy prerequisites; compiler acquisition remains outside accepted admission as documented.

- [x] 9.6 Verify shared compiler/source work survives one waiter canceling, the final waiter releases abandoned work and concurrent callers receive their own batch results without duplicate compilation.

  Evidence: Shared source and compiler cancellation/retry regressions passed with one compilation and independent returned batch IDs. Already satisfied waiter reference ownership, final-waiter abandonment and failed identity acquisition eviction; retained these rules without a second registry.

- [x] 9.7 Verify success, render failure, timeout, cancellation and renderer-close failure all release scheduling capacity; failed acquisition is retryable and cached assets remain within existing byte and entry bounds.

  Evidence: Preparation tests passed for success, failure, timeout, cancellation and renderer-close failure releasing capacity. Kept byte/entry LRU bounds and retryable failed acquisition; close failure remains an explicit failure rather than a verified result.

- [x] 9.8 Verify the portable renderer host and live export use the retained scheduling implementation with exact inert payloads, resource blocking, applicable notices and offline behavior; remove any rejected scheduler and its dependencies.

  Evidence: Portable report/export extended checks passed (2 tests, 31.03s), including real diagram preparation, exact inert data, resource blocking, moved artifact preview, offline rendering, notices and feedback. Kept the same DiagramBatch in live/portable hosts and included the typed error module in identity/manifests; no rejected scheduler dependency remains.

Hint: [DiagramBatch](../../../packages/report-renderer/src/diagram-batch.ts), [prepared host](../../../packages/report-renderer/src/prepared-diagram-host.ts), [report adapter](../../../packages/runtime/src/reporting/report-export.ts) and [preparation regressions](../../../packages/runtime/tests/integration/diagram-preparation.test.ts) define the seam. Compiler identity is acquired before admission today; do not silently change the meaning of the accepted batch budget or undo successful acquisition caching and forwarded AbortSignals already present.

## 10. Share observations without sharing authority

- [x] 10.1 Use owned payload contracts for freshness and connection events at producer and consumer; verify malformed payloads preserve the last valid state and trigger only the existing bounded repair behavior.

  Evidence: Shared freshness/reconnect Schema contracts now type the producer and validate the browser consumer. New malformed custom-payload regression plus all 44 resource/AX/observation checks passed; malformed notices preserve last valid data and do not grant authority or invent extra repair work.

- [x] 10.2 Evaluate equivalent active-session inventory reads at actual authorized endpoints; retain independent reads where actor services differ, or share only demonstrated equivalent reads within one observation. Verify session-specific evidence and later fresh observations; record the actual read-count disposition without claiming an unimplemented reduction.

  Evidence: Revised opportunity after source evaluation: aggregate rows observe distinct actor-native endpoints and historical roles fail current-assignment checks before live access. Kept independent inventories and bounded concurrency; no fictitious global inventory or reduced-read claim. Updated work-visibility delta and decisions.md to state retained behavior.

- [x] 10.3 **Evaluation:** assess a request-scoped resolver against a simpler explicit shared read for concurrent duplicates; retain the cleaner implementation with endpoint/team isolation, no global authorization cache and no artificial delay where batching has no benefit.

  Evidence: Installed RequestResolver API and runtime routing were evaluated. Declined resolver/prototype: aggregate worker reads have no demonstrated equivalent endpoint/authorization key, so scheduling/cache machinery would add state or erase isolation. Existing feed coalescing remains the useful shared observation seam.

- [x] 10.4 Verify shared feed subscriptions retain independent baselines, order and terminal state; canceling one subscriber cannot terminate another or native execution, and producer failure cannot strand live subscribers.

  Evidence: Feed/SDK observation and connection-recovery tests passed with independent baselines, terminal/reconnect handling and local detach. Already satisfied existing Effect PubSub/Queue and per-subscriber projection ownership; retained them without an RPC transport rewrite.

- [x] 10.5 Verify connection reuse and observation changes preserve forced detail-read fencing, failure eviction, finder coalescing, periodic recovery and explicit unavailable native activity rather than guessed idleness.

  Evidence: Inbox detail fencing/failure eviction and browser/native observation recovery suites passed. Kept forced-read generation checks, finder coalescing, periodic recovery and explicit unavailable activity; no cached activity becomes mutation authority.

Hint: [observeSession](../../../packages/runtime/src/opencode/session-observer.ts) reads active inventory per session, while [supervision aggregation](../../../packages/runtime/src/workflow/read-model/worker-queries.ts) observes many sessions. [Workspace feed](../../../packages/runtime/src/web/agent.ts) and existing AG-UI subscription fixes already have deliberate lifetimes. No new transport or arbitrary native RPC proxy is needed.

## 11. Simplify the browser observation lifetime

- [x] 11.1 **Evaluation:** compare a scoped Effect observation owner with the current injected clock/transport/visibility adapters; prototype only that module if it reduces reconnect/abort/invalidation state, and record why the retained implementation is simpler while meeting the work-visibility delta.

  Evidence: Source/API evaluation in decisions.md retained the injected clock/transport/visibility owner. A scoped Effect replacement would still need its epoch/repair state and SDK detach rules while adding another mounted runtime. Declined prototype rather than adding a second scheduler or retry loop.

- [x] 11.2 Verify failure and clean closure reconnect within the existing bounded policy, hidden-page behavior and jitter are deterministic under supplied dependencies, and only one eligible connection attempt exists.

  Evidence: Deterministic browser observation and transport regressions passed for clean/failure reconnect, supplied clock/jitter, visibility and one connection attempt. Already satisfied; retained current bounded policy and dependency seams.

- [x] 11.3 Verify baseline repair, epoch retirement, ordered deltas and coalesced invalidation survive cancellation and overlapping updates; no late result can replace newer valid state or invalidate unrelated queries on freshness-only events.

  Evidence: Observation repair/epoch/gap/coalescing regressions passed, including the new malformed-notice case. Already satisfied late-result fencing and scoped invalidation; shared payload schemas make those checks explicit without changing repair scheduling.

- [x] 11.4 Verify dispose/remount and SDK request ownership cancel only local observation, leave concurrent native Stop handling intact and never admit input or stop native work implicitly.

  Evidence: SDK transport cleanup and concurrent native Stop tests passed. Already satisfied disposal/remount canceling local HTTP observation only, no input replay and no implicit native lifecycle operation.

- [x] 11.5 Verify the retained implementation integrates with existing Atom/React and CopilotKit lifecycles without a second runtime owner, duplicate retry loop or old/new observation implementation left in production.

  Evidence: Runtime and web typechecks plus observation regression suites passed. Retained existing Atom/React/CopilotKit lifetime ownership and one observation implementation; no additional browser runtime or dependency remains.

- [x] 11.6 Rebuild web assets and verify navigation, drafts, transcript position, focus, forms, reconnection and account switching through the affected browser scenarios at desktop and narrow viewport widths.

  Evidence: Web assets rebuilt; full routine browser suite passed, plus all 18 inspector observation scenarios passed in 33.92s. Verified drafts, route/selection/reload, focus/forms, narrow layout and reconnect; real Dex account-switch/private-state checks also passed. Retained existing browser owner.

Hint: [WorkspaceObservation](../../../apps/web/src/workspace-state/observation-client.ts) is already a testable module with injected adapters. [Observation request tests](../../../apps/web/tests/observation-transport.test.ts), [web observation tests](../../../packages/runtime/tests/fast/web-observation.test.ts), [connection recovery](../../../packages/runtime/tests/unit/web-connection-recovery.test.ts) and [inspector journey](../../../packages/runtime/tests/e2e/inspector-observation.test.ts) are the parity surface. React render/debounce hooks remain outside blanket conversion.

## 12. Evaluate and integrate Effect SQL only where it improves the adapter

- [x] 12.1 Establish parity evidence for the existing database format and read/write interfaces: request identity, foreign keys, Unicode search, WAL/busy handling, committed data revision, source-link rollback and independent-process claim exclusion.

  Evidence: All 31 work-graph/inbox integration tests passed. Existing real SQLite/process fixtures cover request identity/reopen, source-link rollback, Unicode reads, revision invalidation, WAL/busy configuration and independent-process claim/batch exclusion; retained as parity evidence.

- [x] 12.2 **Evaluation:** inspect the compatible Effect SQL driver and supported Node/OpenCode host APIs before introducing a dependency; assess one scoped work-database adapter seam and record a concrete reduction in validation/ownership duplication or a supported non-adoption decision. Reject any approach needing a library upgrade, data migration, async work inside the existing atomic section or a second production backend.

  Evidence: Inspected installed Effect SQL guide and SqlClient APIs against synchronous runTransaction/WorkGraph. Declined separate-driver prototype: effectful repositories would require restructuring the no-yield atomic callback or retaining the same node:sqlite connection behind extra adapter plumbing, without removing current domain validation. No dependency upgrade or migration.

- [x] 12.3 **Evaluation:** if 12.2 supports adoption, prove one bounded read projection with the candidate schema/query interface against the current row decoder, bounds, null/omission behavior and Unicode results; otherwise record the verified retained read implementation without adding a prototype.

  Evidence: Conditional read prototype declined with 12.2. Retained current schema-backed row decoder and bounded projections; work-graph/inbox regressions passed for existing read semantics and Unicode behavior. No alternative read path introduced.

- [x] 12.4 **Evaluation:** before expanding an adopted candidate, prove atomic request creation/source linking and claim/transition ownership against the existing transaction contract, including rollback and concurrent processes. Reject the candidate if it needs weaker semantics or manual compatibility scaffolding that makes the module messier.

  Evidence: Conditional write prototype declined with 12.2. Retained synchronous BEGIN IMMEDIATE callbacks; real cross-process claims/batches and rollback scenarios passed in work-graph integration. No async wait, weaker exclusion or compatibility wrapper enters the atomic section.

- [x] 12.5 Complete the retained storage implementation behind the selected service interface; verify session/receipt databases touched by earlier tasks keep their file-privacy, transactional revocation, issuance and restart behavior without requiring them all to adopt one driver.

  Evidence: Retained node:sqlite behavioral interface with corrected initialization cleanup. Work, session and memory database acquisition failure/retry tests passed; team restart/revocation/privacy and real memory publication checks passed without adopting one generic driver.

- [x] 12.6 Verify the selected adapter on every supported execution host it affects, with interrupted setup, close/reopen, unchanged supported database bytes and independent-process revision/claim behavior. A candidate lacking that evidence cannot become the production adapter.

  Evidence: Existing Node/OpenCode host adapter retained, with scoped application close, subprocess transaction/reopen and new still-open-parent initialization-failure tests passing. No replacement driver or new execution host is claimed; stored schema, canonical request bytes and process exclusion remain unchanged.

- [x] 12.7 Remove rejected SQL prototypes, toggles, compatibility shims and unused dependencies; record whether the original or replacement adapter was retained and why its interface and ownership are cleaner, with every required storage scenario still passing.

  Evidence: SQL evaluation produced no prototype, dependency, toggle, second backend or migration. Kept the scoped node:sqlite adapter because its interface already isolates transactions and decoding; all 31 storage/inbox parity scenarios plus partial-acquisition checks passed. Decision documented with source seams.

Hint: [SQLite setup](../../../packages/runtime/src/work/sqlite.ts), [synchronous transactions](../../../packages/runtime/src/work/transaction.ts), [row hydration](../../../packages/runtime/src/work/issue-queries.ts), [work graph regressions](../../../packages/runtime/tests/integration/work-graph.test.ts) and [inbox transaction tests](../../../packages/runtime/tests/integration/github-inbox.test.ts) contain nontrivial existing guarantees. The installed SQL example demonstrates an API direction, not evidence that its driver preserves this host's transaction behavior. Retaining node:sqlite behind a focused scoped service is a valid result of the SQL evaluation.

## 13. Finish the module interfaces, syntax and diagnostics

- [x] 13.1 Give changed reusable Effect operations useful named function traces, using untraced functions where no span is useful; verify caller-visible error/environment types and relevant correlation remain intact without trace noise or mechanical rewrites of untouched modules.

  Evidence: Required package and Effect diagnostics passed with zero warnings/errors. Kept useful WorkDatabase.open, Ax.connect/Ax.operation and Credentials.ensure traces at changed acquisition boundaries; unchanged policy helpers were not mechanically renamed, and caller error/environment types remain explicit.

- [x] 13.2 Simplify changed pipelines and inline generators using the installed guide's conventions; verify branching remains readable, recovery/timeout/provisioning stays at its owner and transparent decorators preserve success, error and requirements types.

  Evidence: Runtime/web typechecks and focused scenarios passed. Kept inline Effect generators at Promise ownership boundaries, Effect.fn for work storage acquisition and function-combinator middleware for connection timing. No scattered runtime execution inside individual domain reads, transparent type casts or blanket syntax conversion.

- [x] 13.3 Reuse library Predicate helpers for touched runtime structural checks with matching semantics; verify array, null and unknown-extension handling are unchanged without replacing schema validation with predicates.

  Evidence: Observation/malformed payload and browser regressions passed. Reused Predicate.isObjectOrArray behind the existing record refinement to retain its exact null/array behavior; Schema continues to validate wire payloads. Kept the small type refinement instead of changing accepted structural semantics.

- [x] 13.4 Add bounded acquisition/operation, queue-wait/outcome, connection-reuse and credential-renewal measurements; verify finite labels, correct duration units and accurate resource counts on failure and close.

  Evidence: AX duration regression records both timeout and success; keyed-access tests return active counts to zero after ordinary/late close; diagram close-failure tests check zero pressure and one outcome per accepted batch. Kept fixed-name millisecond histograms and bounded scalar acquisition/reuse/renewal/queue outcomes, with no identity labels.

- [x] 13.5 Verify traces/progress failure and cancellation/cleanup diagnostics preserve durable outcomes and safe correlation, with no raw keys, provider bodies, source text or per-resource metric labels.

  Evidence: 31 focused AX/resource tests passed after review, including an unexpected invocation preserved through sandboxIO as a defect and late uncooperative RPC completion unable to advance. Existing durable progress/recovery, verifier uncertainty and generation tests passed in routine integration. Kept safe correlation and separate failure meanings without retrying mutations for diagnostics.

- [x] 13.6 Exercise changed services with focused supplied layers/adapters; verify missing dependencies are exposed, no live host fallback is used by isolated tests and unexpected defects are asserted without a universal domain-error repair wrapper.

  Evidence: Supplied-process adapter test passed without host fallback, and runtime/agents Effect diagnostics are clean. Controlled generated RPC, clocks, failing initialization and real fixture children exercise changed boundaries; negative identity checks compile. Unexpected defects are asserted directly, including the AX Promise/Effect bridge.

- [x] 13.7 Remove superseded maps, timers, close paths, duplicate schema/type declarations and unused imports/dependencies only where replaced; verify one production implementation per retained behavior and update affected interface/native API documentation to match it.

  Evidence: Reviewed retained production paths and removed superseded verifier detached chains, TLS settled/timer machinery and duplicate agent/tool type shapes. Split identity compile checks from generated AX contract checks and removed duplicate inbox finalizer registration. Updated supported-apis.md; no dependency, alternate SQL backend, queue scheduler or browser runtime was added.

Hint: [observability](../../../packages/runtime/src/observability.ts), [progress decorators](../../../packages/runtime/src/opencode/progress.ts), [record codec](../../../packages/runtime/src/storage/record-codec.ts) and [test dependencies](../../../packages/runtime/tests/effects.ts) show local patterns. Avoid layering a new facade over an unchanged complex implementation merely to claim service adoption.

## 14. Verify the integrated result and every adoption decision

- [x] 14.1 Reconcile the complete audit coverage table below with task evidence; every candidate has a kept/simplified/reverted/already-satisfied disposition, and no reverted required fix is marked complete.

  Evidence: All 36 audit findings map to completed implementation/evaluation evidence in this task inventory and decisions.md. Retained substantive identity/schema/clock/cancellation/ownership fixes; declined redundant keyed-service facades, mailbox queue replacement, renderer queue workers, request resolver, browser runtime and SQL driver with concrete seam reasons. Disposable live AX acceptance also passed seven native tests; see verification.md.

- [x] 14.2 Run `pnpm check` and `pnpm test:all` on the finished retained implementation; record exact results, starting state and material failures separately from focused retries, rerunning only checks invalidated by a later edit.

  Evidence: Final retained source, including the native compatibility fix, passed pnpm check with zero Effect errors/warnings and pnpm test:all with 825 passed, 3 skipped across 189 passing files (143.54s). First integration had 824 passed before the additional late-result regression; baseline's pre-edit preview timeout did not recur. Exact starting, focused, integrated and disposable live results are recorded in verification.md.

- [x] 14.3 Run affected disposable native AX/worker journeys covering admission/restart, explicit pause/resume, same-name identity drift, verifier custody, preview revocation and retained history; retain sanitized evidence and clean only owned fixtures.

  Evidence: Provisioned and removed a task-owned native AX installation using the existing acceptance lifecycle and a local provider. Qualification passed (1 test, 131.22s including follow-ups); actor connection/replacement, verifier custody, native history, ingress and preview lifecycle passed (5 files, 6 tests, 76.64s), with no skips. Sanitized proofs, source manifest and cleanup assertions are retained under evidence/native-ax and linked from verification.md. Existing services and gateway state were preserved; all owned installation resources were removed.

- [x] 14.4 Run the disposable team OIDC/browser journey for session expiry, per-viewer HTTP/WebSocket revocation, team isolation, deep links and account switching, plus listener succession for the changed ownership path.

  Evidence: Disposable real Dex browser journey passed (1 test, 16.29s) for expiry, per-viewer HTTP/WebSocket revocation, team isolation, deep links, account switching and credential leakage checks. Team listener integration separately passed normal/SIGKILL succession and partial startup contention cleanup.

- [x] 14.5 Run applicable real memory-provider restart/disconnect/publication checks when that adapter changed; retain the evidence for receipt identity, pooled-client cleanup and team-private memory access.

  Evidence: Installed Basic Memory 1.0.0 into a task-owned disposable venv and ran agent-memory plus team-controller integration with ABRACODE_TEST_BM. All 8 tests passed (81.61s), including publication/restart, disconnected stdio replacement cleanup, retained receipt identity and cross-team private memory. No provider dependency was added to the repository.

- [x] 14.6 Verify portable report build/export and offline rendering after relocating the artifact, including diagrams, exact document payload, notices, bounded input/output and failure recovery through the retained scheduler.

  Evidence: Portable React report export extended tests passed (2 tests, 31.03s). Real compiler/diagram preparation, exact payload, offline opaque-frame behavior, relocated artifact/preview, resource blocking, feedback/notices and supported bounds remained intact with the same retained scheduler.

- [x] 14.7 Review the complete retained diff against the goal and per-task cleanliness decisions; simplify or revert any newly exposed complexity and reverify the affected scenarios before accepting the change.

  Evidence: Reviewed the complete retained source/type/fixture diff against the goal. Kept the smaller existing SQL, renderer queue, browser and keyed access owners. Review found and fixed post-RPC deadline checks and Promise defect preservation; 31 affected AX/resource tests passed afterward. Live native verification also corrected optional declaration kind decoding and preserved operation arguments in the replacement test. Seven native tests and the required integrated checks passed after those final edits.

- [x] 14.8 Run `openspec validate modernize-effect-runtime-incrementally --strict`; record final verification and adoption decisions, leave unresolved required tasks open and hand off only the implementation actually verified.

  Evidence: Strict OpenSpec validation passed with all proposal/spec/task artifacts present. Decisions, exact final verification and sanitized live AX evidence are recorded. All 95 tasks are resolved; the change is left unarchived, with only the implementation actually verified represented as completed.

Hint: use the [verification recipe](../../../docs/verification/README.md), [team evidence](../../../docs/verification/team-workspaces.md) and current AX-native recipe. For interactive verification load the project-local agent-browser core skill, use a task-owned named session, retain reproduction steps/snapshots/screenshots and close only that session. Native or provider prerequisites that are unavailable are missing acceptance evidence, not a passing journey. Full project checks belong at finished integration; each earlier task already has its focused checkpoint.

## Audit coverage

Numbers refer to the 36 findings in the exploration that authorized this change. This table is the stable coverage inventory; it does not depend on reopening the chat to identify the work.

| Finding                                                  | Included task(s) |
| -------------------------------------------------------- | ---------------- |
| 1. AX cancellation propagation                           | 3.1–3.3, 3.6     |
| 2. AX encompassing elapsed budget                        | 3.3–3.5, 3.7     |
| 3. Persisted team identity decoding                      | 4.3              |
| 4. Database release before initialization                | 4.4, 6.2, 6.7    |
| 5. Team login/session/preview clock                      | 4.5–4.6          |
| 6. Credential clock, cache age and expiry                | 5.4–5.5          |
| 7. Typed renderer failure classification                 | 9.2              |
| 8. Consumed Kubernetes response schemas                  | 5.1–5.2          |
| 9. Scoped keyed AX access                                | 6.3              |
| 10. Assignment connection ownership                      | 6.4              |
| 11. Operation application lifetime                       | 6.5              |
| 12. GitHub refresh application lifetime                  | 6.6              |
| 13. Memory resource ownership                            | 6.7              |
| 14. Focused infrastructure service composition           | 6.1–6.2, 6.8–6.9 |
| 15. Diagram queue/deferred scheduler                     | 9.1, 9.3–9.8     |
| 16. Verifier job fibers and process cleanup              | 7.4–7.6          |
| 17. Mailbox serialization and notification waiters       | 7.1–7.3          |
| 18. Preview connection/expiration scope                  | 8.2–8.4          |
| 19. Cancellable native TLS probes                        | 8.1              |
| 20. Operator forwards and gateway response lifetime      | 8.5–8.6          |
| 21. Typed error families/reasons                         | 2.7, 5.7         |
| 22. Distinct AX resource identity types                  | 2.1              |
| 23. Computed digest brands and canonical compatibility   | 2.4              |
| 24. Submission and browser capability brands             | 2.2–2.3          |
| 25. Explicit time units and Duration                     | 2.5, 3.3, 5.4    |
| 26. Schema-derived agent/tool input types                | 2.6              |
| 27. Shared custom observation-event schemas              | 10.1             |
| 28. Team manifest and verified identity projections      | 4.1–4.2          |
| 29. Gateway JSON/streamed event schemas                  | 5.3              |
| 30. Effect.fn and readable piping                        | 13.1–13.2        |
| 31. Observation-scoped request reuse/resolver evaluation | 10.2–10.3        |
| 32. Effect SQL evaluation and adapter parity             | 12.1–12.7        |
| 33. Scoped browser observation evaluation                | 11.1–11.6        |
| 34. Explicit dependency and cause tests                  | 1.2, 13.6        |
| 35. Focused tracing and resource-pressure metrics        | 13.4–13.5        |
| 36. Predicate helper reuse                               | 13.3             |

## Implementation evidence

Implementation decisions are recorded in [decisions](decisions.md), with focused checkpoint evidence under each completed task. Final integrated and live verification remain separate from mechanism evaluations.
