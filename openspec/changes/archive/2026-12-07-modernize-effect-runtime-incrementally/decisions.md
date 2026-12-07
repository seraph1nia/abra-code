# Retained implementation and adoption decisions

This change follows the user's implementation instruction: evaluate every opportunity, keep useful improvements, and revise or decline mechanisms that make the module harder to understand. The task evidence records actual checks. A declined mechanism is not an implemented feature.

## Native Promise boundaries and Effect ownership

AX's generated transport and the stock worker plugin expose Promise APIs. Converting their entire callers to a second API would spread runtime bridges through custody and operator code. `TaskOperations.within` instead owns one Effect timeout, supplied Clock and cancellation signal at that boundary. Nested operations carry the same budget; only generated reads retry. Readiness can finish independently for another caller, but cancellation prevents late dispatch. Domain errors remain expected failures; unexpected invocation errors remain defects.

TLS probes use an Effect callback and acquire/use/release bracket. One failed probe interrupts and releases its sibling. Verifier commands use plugin-owned fibers and callback finalizers that wait for the existing process-group and pipe confirmation. Plugin cleanup drains mailbox writes and closes verifier ownership. These changes replace actual detached work and manual callback settlement.

The mailbox's short serialized Promise chain remains. It already prevents stale assignment writes, recovers durable replies after missed events and removes notification listeners in `finally`. A queue consumer and per-request Deferred registry would add another lifetime and duplicate the durable request registry. Explicit mailbox disposal fixes the missing owner without replacing the serialization algorithm.

## Services and layers at real seams

`applicationLayer` accepts a typed platform layer, and `ProcessRunner.make` requires and captures its process service. Application Clock is passed to the native Promise owners. Standalone constructors remain available for standalone callers. `createWorkflow` already accepts `WorkGraph`, runtime, locks and delivery interfaces directly, so another Context tag for every argument would add forwarding rather than a deeper interface.

Default operations, inbox and memory resources created by `createWorkflow` now belong to its scope, including outside `applicationLayer`. Supplied resources keep their original owner. Inbox shutdown stops refresh workers before clearing their detail cache. Database initialization closes an opened handle on failure before publishing a usable owner; work storage still exposes its existing scoped behavioral interface.

`SandboxAccess` already keys acquisition by state, installation, namespace and enrolled endpoint; shares one in-flight acquisition; evicts failed attempts; rejects late results after close; and refreshes TLS material before reuse. Replacing it with RcMap while retaining the synchronous `axApi` lookup would require a second adopted-client map and additional leases. Retain the current owner. Assignment connections already use a scope, an allocation semaphore, bounded request permits, current-assignment checks and scoped observation fibers. Keep those real controls rather than adding LayerMap forwarding.

MemoryProvider already uses scoped RcMap clients with idle expiry and disconnect invalidation. Retain that implementation and repair receipt database initialization at its existing seam. No new connection pool or SQL backend is introduced.

## Diagram queue evaluation

`DiagramBatch` is also bundled into the relocatable CommonJS report host. Its existing admission array enforces two active and eight waiting batches and immediate overflow; its source/compiler registry separately shares compilation and tracks independent waiter cancellation. A two-consumer Effect queue would still need atomic immediate admission, batch-owned renderer reuse, compiler/source sharing, byte LRU and a Promise bridge/runtime in the portable host. It would replace one small array while retaining those harder rules and adding worker shutdown ownership.

Retain the existing scheduler. Change failure classification to `DiagramError.reason`, serialized explicitly across the isolated browser boundary. Keep compiler identity acquisition before accepted admission, existing deadlines, cancellation and cache limits. Include the new error module in compiler identity and portable build manifests. Add bounded owner-local queue/outcome measurements without a second scheduling implementation.

## Observation and resolver evaluation

Aggregate supervision observes at most one active worker per issue. Managed workers route to distinct actor-native services; historical roles fail `assertActive` before obtaining the current connection. There is no shared global active-session inventory across those services. Treating equal method names as equivalent reads would return another actor's activity or erase endpoint isolation.

Retain endpoint-specific reads and the current concurrency bound. Do not introduce RequestResolver scheduling or a global cache for this path. A future demonstrated duplicate within one authorized endpoint can use an explicit observation-local read, but this change makes no lower-read-count claim. Shared feed publication/coalescing already uses Effect PubSub and Queue with independent subscriber baselines. Freshness and reconnect payloads now share Schema contracts at producer and consumer.

The browser observation owner already injects clock, visibility, random jitter, transport and baseline reads. Its Atom/React owner disposes those subscriptions and AbortControllers. Replacing only the scheduling implementation with Effect would still need the same epoch/repair state and SDK detach rules while adding a per-mount runtime. Retain the current implementation and its deterministic recovery tests; do not add another retry loop or runtime owner.

## Effect SQL evaluation

The installed `effect/ai-docs/src/40_sql/10_basics.ts` uses a separate `@effect/sql-sqlite-node` driver, schema-backed effects and repository layers. That driver is not installed here. The current WorkGraph already isolates domain repositories behind an injectable interface, owns its connection in Scope and validates rows with existing contracts.

`runTransaction` is deliberately synchronous: BEGIN IMMEDIATE, all ownership/source-link checks, writes and COMMIT occur without a yield. It preserves the original failure on rollback. The current adapter also owns JavaScript Unicode case folding, WAL/busy configuration, committed `data_version` observations and independent-process claim exclusion. Introducing effectful query composition would require restructuring that atomic callback, or retaining the same node:sqlite connection and adding an Effect SQL adapter alongside it. Neither removes existing validation or policy duplication at this seam.

Decline the driver/projection prototype and retain one node:sqlite backend. Repair failed initialization and verify the existing read/write and cross-process regressions. No dependency, data migration, alternative backend, toggle or rejected prototype remains. This is a maintainability decision, not a claim that Effect SQL cannot support SQLite generally.

## Units, errors and diagnostics

Use distinct brands where two string identities can be interchanged incorrectly: AX incarnations, current web submissions, browser capabilities and computed digest purposes. Preserve their serialized grammar and canonical hash material. Derive agent/tool input shapes from owning schemas. Keep epoch-second credential and epoch-millisecond session formats; use named conversion callbacks and Duration/monotonic clocks rather than branding every numeric arithmetic result.

Validate consumed native fields before decisions while retaining all original declaration extension fields for fingerprints. Keep provider JSON private and classify malformed stream data without its body. Existing error families and safe public codes remain; renderer reasons stop depending on diagnostic wording. Measurements use fixed names, finite outcomes and scalar owner counts, never labels containing resource IDs, user IDs, source text or credentials.

## Verification

Focused results and the initial suite failure are recorded under the corresponding tasks. Integrated results and live prerequisites are recorded in [verification](verification.md). No skipped or unavailable live journey is represented as passing acceptance.
