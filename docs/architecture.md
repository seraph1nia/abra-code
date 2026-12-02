# Architecture

The application layer supplies platform FileSystem/Path/process services and captures them for registered callbacks and monitor fibers in the host plugin scope. Standalone adapter use retains live platform defaults; ordinary reads, directory-name reads and default string writes use injected FileSystem services. Node overloads remain for no-follow file opens, bigint identity, directory entries and specialized write options. Per-command scopes still wait for process-group termination before releasing ownership.

Native-client acquisition is lazy and shared: concurrent initial requests use one acquisition, successful clients are retained, and discovery failure expires immediately for a later retry. It performs no discovery during plugin registration. The local operation registry uses scoped FiberMap ownership; request-version fences, durable stop/generation records and kernel locks remain independent. Closing the application disposes the controller registry before its scoped database closes.

Expected invariants inside Effect generators yield typed domain failures. Pure normalization, record compatibility checks and synchronous SQLite transactions retain explicit synchronous assertions; their adapter boundary maps failures without changing transaction atomicity. `domainEffect` retains a compatibility boundary for synchronous domain helpers, while unrelated programmer defects remain defects. Native tool-policy rejections use the recoverable native tool-error channel.

Workflow evidence projections in `packages/runtime/src/workflow/evidence.ts` carry required provisioned, approved, verified and delivered fields into checks, finalization and actor retirement. They establish schema validity for an observation; generation, operation ownership and exact-content checks still run before committing side effects. Full-spec, lightweight, research and setup policy distinctions remain in the controller. The mailbox adapter validates native origin and current assignment before dispatch and before releasing an answer; it does not hold controller coordination across report commands. `Obligations` owns each stateful question, wait and progress commit, including delivery replay evidence in the same record write. Progress checks replay again after external evidence capture, under the short commit lock shared by independent controllers. `Messages` applies the same rule to worker replies. Repeatable reads and research/visual publication keep their domain identities rather than acquiring a generic report-command log.

`CodingChecks.prepareApply` owns the approved-content preparation shared by initial Apply entry, authorized-phase recovery and capacity retry: full-spec planning/schema readiness, then current fingerprint and configured approval checks. Callers still own phase and correction authority. `WorkerSessions` owns native admission and uncertain-prompt recovery; paused resume continues the retained prompt without passing through fresh-turn preparation.

`Finishing.verifiedCandidate` freshly resolves the retained candidate ref and joins its head/fingerprint to complete successful captured command results, confirmed verifier retirement and the assigned independent Review session. This establishes content consistency only. Archive retains specification gates, delivery retains archive-tree and publication ownership, and merge retains publication bindings, human approval, feedback and forge gates. A producer from an earlier valid assignment remains valid; current operation ownership is checked separately before merge admission. No persisted readiness authorization is introduced.

AbraCode’s SQLite work graph owns issues, priority, repository association, dependency edges and execution claims. Every issue has an explicit `repository_id`. One execution snapshots the workflow and approval/delivery policies before claiming the issue. Request identity and issue creation commit together; claims and guarded transitions run in database transactions.

OpenSpec is the only artifact/task authority. Plans and implementation checklists are real files in the issue branch. AbraCode inspects the configured schema and JSON CLI results; it does not mirror tasks into the work graph.

OpenCode owns native sessions and its worktree inventory. Abra uses actor-local sessions and checkouts for issue work; the controller retains bare Git objects and workflow relationships/checkpoints in native plugin storage. Substrate owns actor lifecycle and isolation. The SQLite work graph remains the issue authority.

```mermaid
flowchart LR
    S[OpenCode Supervisor] --> C[Abra controller]
    C --> B[SQLite work graph]
    C --> G[Bare Git objects and delivery]
    C --> A[Substrate actors]
    A --> W[Writer: Explore then Apply]
    A --> V[Independent command verifier]
    A --> R[Independent Review]
    W --> O[Actor-local OpenCode and OpenSpec]
```

## Modules

The [runtime refactor evidence and ownership inventory](verification/runtime-refactor.md)
records the source baseline, field/caller boundaries and measurements for the
workspace refactor. Its baseline passes are not final implementation evidence.

`packages/runtime/src/config` inspects/registers explicit projects and runs authorized setup delivery. `packages/runtime/src/git/source.ts` owns managed clones, remote identity/discovery, fetching and inspection; `packages/runtime/src/git/workspaces.ts` owns controller bare object provisioning and receipt-gated actor retirement shared by issue executions and setup. `packages/runtime/src/work` owns the work graph; `packages/runtime/src/openspec`, `packages/runtime/src/opencode` and `packages/runtime/src/git` adapt authoritative systems. `packages/runtime/src/workflow/controller.ts` enforces the lifecycle. `packages/runtime/src/storage` persists native records and applies OS locks. `packages/runtime/src/recovery` handles events and reconciliation; `packages/runtime/src/scheduler` filters/prioritizes native ready work. The plugin entrypoint only assembles these modules.

Batch intake reuses `WorkIntake` policy checks and `SqliteWorkGraph` transactions.
`work/batch.ts` owns the bounded keyed definitions and deterministic local-reference
normalization. The fresh v1 schema stores batch retry receipts and their issue-key
mapping beside the issue, request, dependency and event tables. The receipt binds
original input; the ordinary graph remains authoritative for current task state.
A complete DAG and all repositories/scopes are checked before writes. Commit
publishes all items together; restart reads the same receipt rather than creating
replacement tasks. Intake grants no admission or checkpoint authority. Existing
native Supervisor tool-success events wake the coalesced reconciliation queue;
periodic reconciliation remains the fallback, with automatic scheduling opt-in.

## State and gates

`workflow/messages.ts` owns follow-up prompt intent beside the existing execution,
using schema-owned bounded identities/payloads in `message-contracts.ts`.
OpenCode owns queue delivery and context. The original assignment capture remains
immutable; the native guard resolves distinct follow-up IDs from trusted retained
state. Kernel operation ownership serializes admission, while short fresh-record
updates preserve concurrent worker reporting without holding coordination across
native callbacks. Uncertain admission holds capacity and forbids replacement
until native evidence or confirmed stop resolves ownership. Pause supersedes
intents, cancels all owned queued IDs before one interrupt, and preserves consumed
history. No message grants plan, scope, merge or delivery authority. See
[steering operations](operations.md#tool-workflow) and
[native evidence](verification/features/steering.md).

| Transition                                    | Required evidence                                                                                                                                   |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| claiming → provisioning                       | Atomic work graph claim with exact execution actor and in-progress status                                                                           |
| provisioning → exploring                      | Retained bare Git base/target, captured native inventory, validated actor/source, setup and bound native role session                               |
| exploring → planning → awaiting_plan_approval | Explore outcome succeeded; only planning files changed; complete configured artifacts; strict validation; real task tracking; planning files staged |
| awaiting_plan_approval → applying             | Current plan fingerprint matches; authorization receipt required by execution policy                                                                |
| applying → verifying                          | Successful worker outcome, unchanged approved planning contents, all real OpenSpec tasks done                                                       |
| verifying → archiving                         | Checks passed for current content; independent Review passed for the same fingerprint, with full-spec verification evidence when applicable         |
| archiving → delivering                        | Exactly one archived change; canonical specs strictly valid; archived Git tree recorded                                                             |
| delivering → awaiting_merge                   | Retain the verified commit and tree, push that SHA to the owned ref, confirm the remote SHA and the owned PR URL, base and head for PR delivery     |
| awaiting_merge → cleaning                     | Authorized protected merge and verified target ancestry, or exact configured remote branch preservation                                             |
| cleaning → completed                          | Confirmed actor retirement after delivery/preservation receipts; issue closure re-read                                                              |

Blocked/failed work is reflected in the work graph with guarded ownership updates. Interrupted/recovery-required executions retain their evidence and actor assignment. A paused worker is stopped without removing its session. An idle/succeeded model is never itself a completion gate.

The application entry point assembles controller dependencies. `Controller` exposes
the named admission, execution, publication, verification, attention, context, lead,
communication, obligation, report and query ports from `public-api.ts` directly.
Native tools, web handlers, scheduling and monitoring call those owners. Controller
methods retain surface binding, combined supervision and resource closure. Queries
remain a separate read-only owner; observers
and assignment lookup have no access to command adapters. Setup receives the
same workspace/delivery owners directly.

Lifecycle snapshots preserve the phase evidence validated by storage. Preparation
writes use explicit drafts, and shared evidence projections require their inner fields,
including the retained object repository. Planning completion joins the plan-approval
phase commit. New planning captures have one tree/pin; historical index/candidate pins
remain authoritative at the compatibility seam. See the
[owner/caller map and verification](verification/workflow-contract-quality.md).

`workflow/authorization.ts` owns exact-content checkpoint evidence and durable
approval form collection. Its read-only `CheckpointEvidence` module shares the
supplied Git adapter across plan capture, browser observation and verification;
`Queries.checkpoint` receives no form or write adapter. `Authorizations` retains
form identity before a native request, commits only owned approval receipts, and
recollects pending forms after restart. Retained approval status does not prove
current content: admission and verification recheck the plan, including revision
identity. Phase changes, schema validation, operation locks, finishing readiness
and policy-specific controller gates remain with their existing owners. Keeping
evidence and form collection together avoids repeating content/receipt ordering
in web and recovery callers; a shared predicate alone would leave that ordering
with those callers.

`WorkerSessions` owns native worker admission, session-location validation, turn observation, retained admission recovery and native stop confirmation. Explicit checkpoints require a successful turn without resubmitting its prompt, and retain the completed role for role-specific evidence checks. Recovery reuses retained session/prompt IDs; an authorized new turn may reuse the session with a fresh prompt. `WorkAdmission` owns validated intake, atomic claim/capacity admission and
resumable provisioning. `ExecutionRecovery` owns retained-claim reconciliation,
uncertain publication/admission recovery, approval/capacity waits and cleanup
continuation. `Advancement` coordinates phase progression, correction and explicit
control/checkpoint gates. Their continuation callbacks are bound by application
composition; each use case declares only the dependencies it uses. Existing pure
role, finishing-readiness and synchronization decisions remain the shared policy
seams. `ExecutionTransitions` owns phase writes, pause/stop checkpoints, failure reflection and notifications; `Finalization` owns archival, delivery evidence and retirement. A successful native turn still requires matching planning, task, verification and Review evidence.

Pause persists the stop request and advances control generation in the controller, then interrupts its owned operation and obtains exclusive execution ownership. `WorkerSessions` cancels the exact retained native prompt, interrupts recorded sessions and confirms quiescence before releasing worker activity/capacity fields. One controller helper commits the confirmed stop and stopped-operation checkpoint for both foreground pause and restart reconciliation. Native waits run outside shared coordination; uncertain stopping retains the request and reservation.

Short controller-lock sections serialize claims, capacity reservations and validated record commits across processes. Execution-specific kernel locks own slow checks, provisioning, delivery and retirement outside global coordination; reconciliation bounds parallel tickets. Registration/setup have separate resource locks. Never acquire an execution lock, wait for native stop, run Git/checks, or make network calls while holding coordination. Native session/prompt IDs and operation generation, fingerprint and expected postconditions are persisted before submission. Commits reject changed operation identity/input or control generation and preserve newer diagnostic observations.

Execution/setup full replacement also requires the current record revision.
`Records.saveOwned` commits an explicit field set against current retained
execution data under that same short lock, including intentional field absence;
`saveFinishing` owns selected nested finishing fields. Both retain execution,
generation and operation checks and all existing immutable-history validation.
An old aggregate is not a partial patch. Verification owns its command wait and
receipts; worker completion owns its capacity observations. Their commits cannot
overwrite concurrent progress, questions, failure incidents or report evidence.
The admission index captures active records before exclusive coordination. The commit rechecks the revision and retries the capture if a peer wrote in the meantime.

Worker reservations and initial provisioning consume execution slots. Idle claims, retained actor assignments and pending approvals can outlive their slots. Each new worker turn checks global, repository and role limits under the controller lock. A worker asking for input releases its reservation once the controller confirms that the assignment has stopped. An external writer or uncertain native admission continues to hold its slots. Omitted execution limits inherit the worker limit at the same scope.

Native events trigger deterministic reconciliation. A 30-second fallback handles dropped events/crashes. Synthetic Supervisor messages do not trigger new model turns or recursively enter the worker event handler. Worker history remains after resource retirement.

## Enforcement boundary

Explore, Review and Research expose native shell only for agent-browser commands; they have no delegation tools. Explore writes only its change directory through native edit/write or GPT-family patch; Review is read-only. Workers cannot invoke management or approval tools. Session hooks remove non-role tools; execute hooks reject inactive sessions and escaping paths. Supervisor native write/shell tools are excluded. Apply receives shell execution for real development, while delivery and closure remain controller operations.

The supported trust model is one Abra installation per team or user. The host controller
retains Git/forge access, Substrate controller credentials and provider configuration.
Substrate isolates actor filesystems through gVisor. A writer gets committed source
through a bounded Git bundle, no origin or controller Git credentials; a verifier
gets no model provider configuration. Worker native permissions and mailbox bindings
constrain roles inside the actor. They do not isolate trusted command harnesses from
other code running as the same actor user. This cleanup adds no tenant boundary,
cloud access broker, nonroot worker or separate harness identity.

`workflow/coding-execution.ts` is the controller's coding capability contract;
`workflow/sandbox-observation.ts` carries diff/history/preview/inventory reads.
`Runtime` exposes those contracts without a concrete all-purpose worker service.
`WorkerSessions` owns native admission and retained prompt identity. Missing managed
routes fail at `sandbox/runtime.ts` dispatch and cannot select the central server.

`sandbox/assignments.ts` derives and validates selections from existing records.
A resource identity comprises environment, name, actor UID and template UID. Role,
session, prompt and generation belong to its assignment; stopped/retired dispositions
are retained observations, not live Substrate state. Explore and Apply share the
writer with separate assignments. Verifier and setup have command-only mailbox
bindings; their session-shaped IDs do not prove admission of a model session.

`sandbox/coding-workspace.ts` orders provision, bind, source import, location reload
and setup before native admission. `sandbox/connections.ts` owns pooled clients,
in-flight calls and event scopes; every use revalidates current records.
`sandbox/reports.ts` owns refresh scheduling and typed report transport.
`sandbox/lifecycle.ts` rejects new calls, revokes previews, closes observers, drains
owned calls, retains observations, suspends and records the stopped disposition.
Adoption, verification, Review and publication retain their existing authorities.
`sandbox/services.ts` composes those owners without another operation facade.

`packages/ax` owns the pinned protocol, explicit client acquisition and Task
operations. `sandbox/ax.ts` adds qualification, launch evidence and native worker
connections. `operator/ax/` owns enrollment and model-access administration.
`SandboxAccess` scopes credential material and connections to the application.
`NativeEndpointProbe` verifies the enrolled API and router peers. New connections
read renewed material, and scope close releases owned sockets. Native HTTP and
previews use authenticated CONNECT. Operator enrollment owns the private NodePort
exposure and AX mTLS entry. The dedicated local deployment uses an isolated
maintenance window during native recovery.

`sandbox/evidence.ts` owns bounded diff and transcript observations, sharing native
message projection with presentation adapters. Stopped/retired inspection reads
retained evidence without contacting an actor. The retained transcript is the latest
eight-message excerpt, not a complete archive. Candidate/delivered diffs read bare
Git objects after retirement. Web, AG-UI/CopilotKit and A2UI keep their current wire
shapes and native execution authority.

Name-routed CONNECT still cannot atomically pin an actor UID across concurrent
external administration. Pre/post checks and preview revocation detect drift but
do not satisfy the stronger, already-unsatisfied
[unsynced routing requirement](../openspec/changes/simplify-actor-session-routing/specs/execution-coordination/spec.md).
See [pinned API evidence](supported-apis.md#substrate-application-previews-v101) and
[cleanup ownership/verification](verification/sandbox-contract-cleanup.md). This
refactor does not claim that gap is fixed.

## Deliberate MVP limits

- One controller home/native management server per team or user, with Substrate actors for coding. The supported local deployment is Linux; full macOS acceptance remains unverified. There is no distributed scheduler or shared-host tenant isolation.
- `full-openspec` uses repository-local planning and CLI task tracking; task-checkbox approval normalization currently targets `tasks.md`. `lightweight-fix` uses an approved scope with configured checks and independent review. `research-only` retains an immutable scoped report without implementation or delivery.
- GitHub PR delivery supports configured merge, squash and rebase with an exact-head guard. Required-only check policy and no-check delivery require explicit configuration; unavailable required policy stays unconfirmed. Merge queues and required-workflow identities without supported check evidence remain unsupported and waiting.
- A configured `branch` delivery preserves the exact remote commit and can close without merging. Choose it only when that is the desired deliverable.
- Actor retirement requires delivery or report preservation and confirmed stops. Ignored actor dependencies are not a durable artifact store; preserve required outputs explicitly before retirement.
- PR discovery refuses multiple matches, changed identities or closed-unmerged PRs. Description updates replace only an unambiguous controller-owned summary section. Automatic repair remains disabled pending its explicit bounded policy.
- Server restart recovery begins when the central location is activated. `pnpm start` and `pnpm service:restart` do this without a UI. A separately restarted raw server needs that bootstrap.
- Reconciliation never steals claims or blindly recreates resources with ambiguous ownership. Human repair remains necessary for such states.

## Effect runtime

The server plugin uses `@opencode/plugin/effect`. `applicationLayer` builds the live controller and its injected adapters once per plugin scope. `Layer.build` retains database resources in the host scope after registration completes, so registered callbacks keep a live connection until plugin unload. Backend interfaces return typed `Effect` values, and traced `Effect.fn` operations expose `CrewError` failures. Synchronous domain assertions are converted into that error channel; programming defects remain defects. OpenCode's plugin declarations expose some operations with `unknown` failures, which the native adapter normalizes immediately. The narrowly annotated lint exceptions cover that upstream contract.

The plugin scope owns SQLite connections, scheduler leadership, hook/tool/RPC registrations, monitor fibers and event subscriptions. Monitoring coalesces event bursts through a bounded dropping queue. Each reconciliation tick advances independent executions concurrently under individual ownership, with periodic reconciliation and event reconnection as fallbacks. Closing the scope interrupts work before releasing leadership. Kernel locks through `fs-ext` coordinate independent processes. Node callers own scoped file descriptors; the embedded OpenCode/Bun host uses a scoped Node holder for native-addon compatibility. Nonblocking shared/exclusive acquisition uses cancellable retries. Closing a scope closes the descriptor or stops the holder. Process death releases direct ownership; a helper releases on parent stdin EOF.

Subprocess interruption terminates the command’s private process group and waits for the child to close, escalating to SIGKILL for surviving descendants, before releasing writer ownership. Filesystem mutations and record writes finish before interruption releases ownership. Temporary PR files and proposal handles use scoped acquisition and release. Durable intents, native IDs, authorization receipts and delivery evidence still provide restart recovery; fiber interruption does not roll back admitted native work or replace reconciliation. Mutation retries remain guarded by existing identity and evidence checks.

`@opencode/client/effect` supplies HTTP operations and Streams, using the same pinned Effect 4.1.4 runtime as OpenCode 2.3.0. Authentication is captured in a supplied HTTP client. Controller and adapter interfaces retain native ID brands, and the adapter encodes transcript schemas back to wire values for diagnostics, including millisecond timestamps. Effect and host packages stay external to plugin bundles.

The browser frontend owns a scoped HTTP/AG-UI observer. Effect HTTP atoms own typed reads, cancellation and invalidation; TanStack Router owns resource bookmarks. React/catalog components render both generated views and immutable reports. The portable export excludes live app capabilities. The custom terminal observer is retired; native CLI attachment remains OpenCode-owned.

## Domain contracts

Execution writers commit named fields from current retained state with
`Records.saveOwned`; setup uses `saveSetupOwned` against its independent key.
`create` refuses occupied identities. `beginOperation` compares the previous
execution/generation/operation before replacing only the operation. Pause and
explicit policy/scope revisions retain the revision-checked control boundary.
Full record replacement remains a strict current-revision operation inside the
repository; production lifecycle callers no longer submit whole working copies.
There is no stale-field merge whitelist.

| Writer                         | Owned evidence                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------- |
| Transitions                    | Phase, recovery reason and explicit caller-supplied transition fields           |
| Capacity                       | Reservation, wait and idle observation                                          |
| Worker admission/completion    | Session/prompt/context bindings, progress interval, capacity and worker failure |
| Obligations and diagnostics    | Their decisions/waits/progress or attention incidents/turns                     |
| Verification and feedback      | Command waits, check/Review receipts, feedback and forge observation            |
| Correction and synchronization | Explicit reset fields and append-only revision histories                        |
| Workspaces                     | Base/target, directory identity and retained retirement/disposition evidence    |
| Publication and cleanup        | Exact archive/publication/receipt fields and cleanup blockers                   |
| Finishing                      | Named nested finishing fields, preserving other finishing evidence              |

Commit helpers synchronize the caller only after success. A scoped commit may
preserve a newer unrelated field but cannot cross an execution, generation or
operation boundary. Same-field/history conflicts are refused by the retained
invariants; recovery rereads current state rather than replaying a full stale
working copy. Commit helpers perform retained-state reads and writes; native
session and worktree effects remain with their callers.

`Queries.observe` captures only retained issue, project, execution and setup
collections. A short shared record-coordination section prevents record commits from
interleaving; the work graph's committed event sequence is checked before and
after capture because intake also commits independently of that lock. A changed
graph discards the attempted bundle. The successful request-local bundle retains
its source revision, capture time and individual record revisions. It never
caches mutation authority.

Observers make at most three nonblocking shared lock attempts, each with a 500 ms
deadline for asynchronous capture work. Contention or slow storage produces a
classified `OBSERVATION_UNAVAILABLE` resource result, preserving last-valid UI
state rather than publishing a mixed bundle. The 50/100 ms retry backoffs happen
outside capture coordination. Other readers may share capture ownership; commits
remain exclusive, and a shared section cannot upgrade into a write. Cancellation
releases coordination.
Native session, OpenSpec, Git and other external projections run after capture;
their separately labeled observations are not an atomic native/storage snapshot.
The SQLite revision read neither writes nor takes a writer transaction.

`packages/contracts` (`@abracode/contracts`) owns browser-safe schemas, identities,
HTTP contracts and bounded catalog/resource/report definitions.
`packages/presentation` (`@abracode/presentation`) depends on those contracts and
owns pure React primitives, tokens and captured rendering. `apps/web` and
`apps/report` declare both as `workspace:*` dependencies and consume explicit
exports. Shared modules have no filesystem/controller/native-registration
capabilities; frozen rendering also excludes router, admission and live queries.
Oxlint checks both value and type dependency edges using its upstream AST API.
Root forwarders temporarily preserve host schema imports while runtime ownership
is extracted. Host resolvers and projections remain at the host boundary.

`packages/runtime/src/identities.ts` defines schema-backed identities for issues, repositories, executions, operations, requests, obligations, reports and other named resources. Commits, Git trees, content hashes and fingerprints remain distinct types. Native sessions, messages, forms, projects, models and paths reuse OpenCode's brands. Text, command arguments and raw I/O remain strings; adapters decode consumed values before passing domain identities into the workflow. Construct generated identities at their owner rather than casting strings or rebranding already typed values downstream. Path brands identify path roles; containment and Git reference validation still run in their owning adapters.

Schemas own record and protocol shapes. Domain types derive from them, with mutable working execution state for transitions and a discriminated `SavedExecution` for decoded phase evidence. Config loading and project reads resolve defaults at their boundaries; `createExecution` captures a complete policy snapshot once at admission. Setup has its own discriminant and permits an empty change name before initialization. Wait kinds determine their reference type, and native question results require an answer only in the answered variant. OpenSpec and forge observation contracts live in pure schema modules shared with storage and native/browser observation.

`Records.update` performs read/validate/change/save under controller coordination. Stale operation commits retain newer observation values and removals. Synchronizing an execution replaces all owned fields, including absence, so a cleared observation cannot survive in a caller's object and reappear on a later save. Unsupported records and invalid record identities stay visible as diagnostics without preventing valid history from rendering.

## Versioned plugin records and backup

Project, setup and execution records use schema version 1. Durable execution variants require phase-specific ownership and preservation evidence. Reads require the current schema version, matching record identity and complete evidence for the recorded phase. A coordinated save preserves additive evidence and increments the record revision. Diagnostics identify unsupported or corrupt records individually in work lists, readiness, the native work surface and doctor. One unavailable record does not hide valid history; new admission and registry changes remain blocked until its ownership is resolved.

Legacy records without a retained verification receipt normalize with an empty verification snapshot: no new commands are guessed from a later project configuration. Preserve their sessions, claims, approvals and worktrees and inspect the missing evidence before an explicit policy revision. A phase name never creates a receipt or authorization. New executions snapshot verification and delivery policy at admission.

Before upgrading real retained work, disable automatic admission, confirm all owned workers and operations have stopped, and export `abra_work_list({include_records:true})`. Save the complete `records` envelope, including unsupported entries and legacy originals, outside disposable worktrees. Keep the native session/worktree inventory and retained report files with that backup. Take a consistent SQLite backup using Node's `node:sqlite` `backup(database, destination)` API while admission is quiescent; do not copy only a live main database file and omit its WAL. Verify the exported identities and restore into a disposable environment before relying on the backup.

Rollback requires writer quiescence. Do not start old code against schema versions it cannot read. A pre-upgrade snapshot is safe to restore only if no later external effects or new work need reconciliation; otherwise retain the upgraded read/recovery path and reconcile forward. Never reset delivery receipts or discard worktrees to make a rollback appear clean.

## Native tool and observer boundaries

Generic tool definitions retain their schemas until native registration. Successful structured output matches JSON content; native Tool.Error carries expected action failures. The strict portable input adapter described in supported-apis.md prevents native input repair from deleting forbidden arguments before validation. Tool progress uses a per-call Context reference with a no-op default for background reconciliation. It reports bounded milestones and counts independently of durable controller evidence.

A Queries observation bundle reads issues and each project/execution/setup collection once per observer request. Readiness, snapshot and detail derive from those values. There is no cross-request authority cache; documents and diffs remain bounded lazy reads. Resource errors affect only the selected resource, while connection errors preserve the last snapshot.

Graph and record committers enqueue invalidations only after durable success. A sliding queue coalesces them in each location's application scope. The publisher crosses a commit-lock barrier, releases it, then emits the home-scoped native event. Publication failure loses an ephemeral hint, never repeats or rolls back a mutation. The web server subscribes and reconnects to native events, with one five-second fallback for missed observations; the browser adds no polling loop.

The browser derives running and queued presentation from the shared native projections. Unknown/unavailable evidence is not idle. Inspector navigation stays read-only, preserves chat/drafts and restores focus. UI caches do not authorize controller actions.

New worker admission validates native location-specific inventory outside shared coordination. Retained session/prompt intent, generation fences and capacity reservations remain authoritative. Recovery observes already-admitted prompts before validating a new admission, so inventory drift cannot recreate an existing turn.

## Bounded runtime observations

Owned operation spans and debug logs include issue_id, execution_id, generation and operation_id. These identities are diagnostic fields, never metric labels. `abracode.observer.requests` labels only the five observer methods; `abracode.admission.waits` and `abracode.worker.failures` label only the four roles. Worker-failure increments follow durable commits and compare session, retained prompt and redacted error identity, so repeated saves/observations do not count a new failure. `abracode.reconcile.duration_ms` records reconciliation duration on every exit. No exporter or telemetry dependency is installed.

## Continuous GitHub feedback

`FeedbackService` shares the central monitor and owned issue operation. SQLite still owns work status; observations never close issues. `GitHubReadiness` evaluates current attempts and required/advisory policy for both observation and merge. Discussion reads include submitted reviews, ordinary comments and every published review-thread comment. The adapter checks the PR URL, target and head before and after pagination. Missing pages, mixed identities and oversized substantive content leave an unconfirmed observation.

An execution's optional version-1 `feedback` aggregate holds source identity, a content/attempt revision, original context, current assessed head and handling disposition. Material edits get a different finding ID; prior revisions enter immutable history. Incomplete reads preserve the previous active set. Limits are 256 active findings, 64 findings per diagnostic/correction batch, 8 KiB per finding and 32 KiB total supplemental job detail. History stops at 4,096 retained revisions rather than evicting unresolved evidence. `Records.feedback` exposes read-only pages of 20 findings, historical revisions and action receipts, including after retirement. Legacy records remain unobserved until an authoritative read succeeds.

`AttentionService` keys PR batches by generation, delivered head and semantic revision set. Polling unchanged evidence does not admit another model turn. Diagnosis, code repair, Actions reruns and external runs have independent finite budgets. Feedback is evidence; it cannot approve scope, public communication or merge.

`Records.saveOwned` commits controller aggregate fields under the same revision/operation checks as native progress, preserving concurrent decision and worker observations. `PRActions` owns prepared/running/uncertain/confirmed outbox receipts. Snapshot policy or a concrete bound native form supplies authority. Persisting running admission precedes a GitHub write; uncertain results are reconciled against exact source identity, never resent blindly. Replies carry an authenticated exact-content action marker. Thread resolution is a separate action and never dismisses a submitted review verdict. A fresh feedback/action barrier remains inside guarded merge.

`ExternalValidation` owns the optional no-mistakes protocol. `validating_external` consumes active capacity even without a native worker. A reserved launch nonce, submitted head, accepted intent digest and validation generation identify one external run. External custody prevents native admission, scope invalidation, publication and retirement. Only a supported offered synchronization command can return custody. The controller preserves the resulting commits, then runs native verification and independent Review; external outcomes supply neither native receipts nor merge authorization.

The native server plugin remains the sole lifecycle writer. The browser lazily reads typed Feedback and external validation in Activity. Work-control requests return to Abra; human approval links focus the existing native form. Observer RPCs remain read-only; management tools enforce location, worker and diagnostic permissions.

Post-archive full-spec correction retains the prior native session IDs in its immutable round and admits fresh Explore/Apply/Review sessions for the revised change. This refreshes path-bound native permissions while keeping old sessions identifiable and inactive. External preflight retains the implementation head even when setup is missing, so diagnostics and explicit setup controls have a concrete target without granting branch custody.

## PR action ownership

`PRFeedback` owns the controller's feedback/disposition/action/correction entry points, due polling and known delivery-block recovery. It shares the existing per-issue `Operations`, short coordinated `Records` commits, correction service and native session inventory. `Advancement` orders lifecycle gates; `Finalization` asks the same coordinator for fresh merge clearance. No second issue lock, record store or feedback publisher is introduced.

The pure `actionPlan` model derives obligations from snapshotted policy and exact delivered evidence. Automatic scheduling and all merge routes consume this model, including actions not yet present in the outbox. Per-kind semantic targets eliminate job-level workflow rerun duplication. Read-only adapter preparation creates a bound write request; the action service commits admission before `submit`, while `reconcile` only observes postconditions. Generation/pause checks protect admission and uncertain writes remain observation-only. Controller policy stays outside the GitHub merge adapter, which retains exact repository/PR/head/target validation and guarded merge argv.

Canonical app-aware check/status observations supply both readiness and feedback; optional Actions details enrich an already classified source. External validation owns its own capacity/admission/custody handoff, returning updated state to the lifecycle dispatcher before native verification. Moving these operations does not change native approval, correction, custody, archival or preservation gates.

## Managed role policy

`packages/agents/src/policy.ts` owns the five managed role boundaries. Worker tool visibility and execution use the captured profile, including historical Review permissions, read contributions and authored denials. Native session permissions, request tool filtering, execution checks and central profile transforms derive from it. Agent Markdown keeps discovery metadata and behavior guidance; injected frontmatter is not permission enforcement. Actor-local sessions receive the captured native profile and permissions. Native file guards protect control files and planning scope; Shell and CLI code execute within the actor under its worker user; tool permissions do not isolate that code from its same-user harness. Native command permissions restrict Explore/Review/Research to `agent-browser` and `agent-browser *` under default deny; arbitrary CLI file arguments or shell redirections are not filesystem isolation. Plan/merge approvals and delivery stay in the controller.

Apply may edit repository `AGENTS.md` files within its owned worktree and approved scope. Native file tools continue to reject `.git` and `.opencode` paths; Explore retains planning-only writes and protected instruction files. `worker-assignment.ts` supplies the shared current-session, role/phase, generation and stop checks used by prompt/tool hooks, context observations and worker report endpoints. Checks evaluate fresh retained state at their existing entry and commit points rather than caching authorization across asynchronous work.

Diagnostic eligibility lives beside each tool definition and defaults to denied. Definitions may distinguish input actions: `config` permits status inspection in an attention turn, but not application. The registration wrapper checks central Abra identity and diagnostic authority before invoking the handler. Attention provenance remains controller-owned; diagnostic eligibility never substitutes for endpoint approval, correction or delivery gates.

Browser support reuses native skills, shell permissions and immutable worker context. `abra-browser` is registered centrally and at every foreign worker location. `workerBrowser` derives a browser name and evidence directory from the native session ID; there is no additional resource database or lifecycle controller. Session permissions add only that screenshot directory to existing read roots. Skill inventory availability remains separate from actual loading, and neither grants tools. Supervisor remains management-only.

Browser guidance and browser-only shell tools are optional admission prerequisites unless a worker profile explicitly requires `abra-browser`. Apply still requires a development shell; full-spec workers still require execution guidance. Browser-dependent work reports unavailable browser prerequisites when needed.

### Delivery outcome observations

Approval, deliverable preservation, native retirement and work-graph closure are separate checkpoints. The shared `deliveryOutcome` projection reads their retained evidence and actual issue status without advancing work. Its `observed_at` is the snapshot time; receipt and cleanup observation times remain independent. Tool output and native ticket detail use the same projection. Missing evidence is unavailable or unconfirmed, never an inferred success.

Ordinary post-preservation ignored/untracked residue is retained in optional `cleanup_blocker` evidence while phase stays `cleaning`. The record binds bounded path samples, completeness, observation/reinspection time and stable fingerprint to execution generation and preservation identity. It is diagnostic data, not deletion authority. Older records omit it; invalid additions remain record diagnostics. No new lifecycle state machine or source of authorization is introduced.

The `complete-work-reliably` follow-up builds on the archived `improve-delivery-outcome-reporting` contracts and the integrated specification Review requirements. Its retained `finishing` evidence is additive: records without it have no observed finishing readiness. `finishing-contracts.ts` owns versioned publication bindings, synchronization history, cleanup preflight, exact native disposition targets, directory-policy receipts and routing receipts. Historical generations remain readable; future generations and mismatched target generations are invalid. A publication binding connects the matching verification/Review fingerprint and archived Git tree to the actual published commit; these different identities are not interchangeable.

`finishing-readiness.ts` separates read-only publication/preflight observations from pure next-action selection. It uses the existing execution phase and owned operation rather than a second persisted lifecycle. The caller must establish native writer quiescence, including queued writers, and retain the resulting observations under current ownership. Git owns content/remote observation, Workspaces owns native/resource identity and cleanup safety, and existing verification, forms, publication and retirement owners retain their mutation boundaries. The selector preserves pauses, external custody, current decisions and completed history. Missing observations are unsafe, while unknown provenance, foreign remote drift and unpublished changes after an external merge require decisions.

Preflight shares generated-directory safety inspection with retirement but never stages, journals deletion, removes output or invokes native removal. Authorized paths are excluded by exact literal Git pathspecs only after safety inspection, so nested generated paths cannot hide their siblings. A retained preflight binds generation, operation, worktree identity, publication, content and authorization revision. Comparing its binding also requires a fresh inventory/safety observation; cached readiness is never merge or disposal authority. The controller `Finishing` coordinator owns mandatory routing and synchronization admission. Finalization passes a fresh local guard to the forge adapter, which calls it after its final remote reads and retains the exact-head merge argument. Setup uses the same inspection owner without becoming an implementation execution.

Synchronization consumes a durable execution allowance before staging: two automatic admissions, then one additional exact-input native receipt per attempt. It processes existing attributable work through verification and independent Review; full-spec archival creates a new revision plan while preserving historical archives. It never launches Apply. Failed checks still use the existing corrective policy. The private candidate Git index records the intended tree without changing the real index, allowing staged-input response loss to retain one admission.

Mandatory finishing forms have retained target, session and form identities, bounded routing retries and a visible undelivered state. Their collection does not consume optional diagnostic turns or wait for a diagnostic capacity slot. Explanatory Supervisor prompts remain serialized. Attention reuse requires matching current generation and underlying session, prompt or operation evidence; disproved incidents remain historical with a superseded disposition. A finishing answer cannot approve merge, resume a pause, authorize new coding or change repository defaults.

The shared optional `outcome.finishing` projection supplies consumed/remaining synchronization allowance, current stage, preflight observation and age, and user questions with routing, choices and form identity. It reads committed evidence only. Legacy absence stays unobserved; closure still comes from the work graph. Native views prioritize current decisions over historical exhaustion without deleting incident history.

## Operational supervision

The optional `supervision_mode` composes existing `auto_schedule`, attention and
correction admission. Omission preserves legacy behavior; manual suppresses new
optional reasoning/repair admission, while automatic postures retain captured
finite budgets and all approval/scope gates. Unattended mode retains human-owned
question incidents without explanatory model turns. The existing form collector
recreates native forms under the same retained identity after restart.

The central scheduler owns one small native-store repository rotation cursor
under the existing kernel leader lock. It writes the cursor only after observing
a retained controller execution intent; graph claims, capacity and dependencies
remain authoritative. A lost cursor commit affects fairness order, never ownership.
Native event bursts and fallback ticks feed the existing bounded reconciliation
queue. Budget exhaustion is recorded without reserving a model-attention slot.

`visibility/supervision.ts` derives mutually exclusive presentation classes from
existing phases, obligations, receipts and fresh native observations. It persists
no state and authorizes no actions. Aggregate reads bound native observations to
128 tasks with concurrency four, disclose truncation and retain independent
approval/delivery/cleanup/closure evidence in detail. Failed native observations
remain unavailable. Research report intent, receipt and acceptance join the
existing stale-save protection so concurrent older controller snapshots cannot
erase independently published report evidence.

## Captured model dispatch

`config/dispatch.ts` validates declarative complete selections and resolves one
model per existing worker role. The native runtime still owns model inventory,
selection and execution. Repository declarations and task input share the same
selector shape; tasks cannot select permission-bearing profiles. Task selectors
are retained in the existing SQLite work graph (`dispatch_json`, schema 1), alongside their
original request and batch identities. The existing
execution configuration snapshot captures every resolved model and its source
before provisioning. Record writes reject rewriting that snapshot, and existing
native preflight refuses unavailable models/variants without a fallback. No
second model router, provider client or agent harness is introduced.

Optional project leads are retained management principals, separate from worker
roles. `workflow/leads.ts` validates scope/revision/session under existing kernel
and controller locks; `lead-contracts.ts` owns the bounded retained registration,
proposal and correlation formats. They reuse the request schema/native admission
adapter in `messages.ts`, graph intake, worker-message routing, obligations,
monitor and shared diagnostic/attention limits. OpenCode owns their conversation.
The static hidden profile has no native file, shell or delegation tools. A scope
or model change requires confirmed stop and explicitly rotates native context,
retaining the old ID as revoked. Single-supervisor operation has no lead records
and keeps its existing authority path.

HTML attachments remain an implementation of the existing Reports owner.
`visual-reports.ts` holds its private capture/publication/recovery logic;
`report-snapshot.ts` derives bounded presentation data from controller evidence;
`report-build.ts` runs the installed Vite/Solid toolchain through the existing
ProcessRunner. OpenCode provides preview, not a report compiler. Existing Reports,
Records, coordination/kernel locks, monitor, Mermaid compiler and Solid components
provide the mechanics. Additional state is only the immutable request/snapshot,
source/template/input/output identities, deadline/reservation and result-notice
identity needed to reconcile crash windows. Research Markdown uses the existing `ReportFile` physical protocol also used by structured and HTML reports: bounded no-follow reads, exclusive installation without replacement, digest/size validation and owner receipt commit before verified staging cleanup. `Reports` retains research identity, scope/base/session checks, acceptance and recovery of earlier retained intents. A refused receipt preserves installed bytes without granting acceptance. Existing receipt paths, digests and additive record fields keep their meaning. The Markdown receipt remains research
acceptance evidence; HTML is an attachment, and local page state owns no workflow
transition. Structured research input is retained alongside publication intent and
must reproduce the verified Markdown before being used as report data.

Two global kernel slots and retained deadlines bound report compilation across
worker/controller instances. The existing monitor forks bounded recovery so a
compiler cannot serialize scheduler/attention progress. A self-deadlined trusted
CLI has no publication authority: the controller validates and exclusively links
the finished artifact, then commits its receipt under a fresh generation check.
A crash after publication reconciles the original digest. A source revision or
occupied output is a refusal, not permission to mint a replacement identity.
This uses no report backend, watcher, message broker, workflow engine or agent
session manager.

Publication and retirement keep their established safe owners (`Finalization`,
`Finishing`, `Workspaces` and report publication). Setup and issue workflows have
different captured authorities and receipts, so they share those primitives
without combining their policy gates into a generic publication/mutation engine.

`@abracode/runtime` owns host/controller/storage/adapters and their tests under
`packages/runtime`. Root `scripts/*.ts` and the native plugin entry retain the
existing command paths as thin package consumers. CLI/plugin exports are explicit;
application internals stay inside the runtime workspace. Browser workspaces still
consume only contracts/presentation. Runtime tests use declared UI-boundary exports
for navigation/form/diff projections and offline verification helper exports;
applications do not import one another's implementation source. Installation-root
resolution belongs to the runtime's source-installation adapter. Generated host
configuration still points at the root native plugin entry and captures the same
home; relocation does not change storage or session identities.

## Execution durability decision (2026-11-16)

Keep the explicit public ports, native execution receipts, owned record updates
and SQLite work graph for this change. This decision compares the resulting
interfaces; it introduces no engine, ORM or physical execution-store migration.

Effect 4.1.4 provides named activities with replayable results and idempotency
helpers. Its own API warns that external side effects must be made idempotent.
That is directly relevant to prompt admission and Git publication after a lost
response. [Activity API](https://effect.website/docs/v4/api/effect/workflow/Activity)

The workflow engine provides execution/resume/activity/deferred/clock facilities;
its memory layer is for development/tests without durability. A persistent
replacement would require a durable backend, not a switch to that layer.
[WorkflowEngine API](https://effect.website/docs/v4/api/effect/workflow/WorkflowEngine)
The cluster implementation persists execution/activity/deferred/interrupt/clock
messages through sharding and message storage.
[ClusterWorkflowEngine API](https://effect.website/docs/v4/api/effect/cluster/ClusterWorkflowEngine)
Durable deferreds offer named waits and external completion tokens.
[DurableDeferred API](https://effect.website/docs/v4/api/effect/workflow/DurableDeferred)
These declarations were also inspected in the pinned local package.

The implications below are our assessment of this repository, rather than claims
that those facilities automatically enforce AbraCode's contracts.

| Option                                                | Benefit                                                                                                           | Required preservation and migration cost                                                                                                                                                                                               |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Current explicit use cases                            | Existing uncertainty/restart evidence remains readable; smaller owners and public ports allow incremental changes | Retain generation/operation/CAS fences, bounded coherent capture and native receipt reconciliation                                                                                                                                     |
| Effect durable workflows                              | Shared activity, durable wait and scheduling infrastructure could replace some custom continuation machinery      | New persistence/runner lifecycle; version old executions; translate retained phase/history; prove human/session/generation/content bindings before completing waits; preserve uncertain external effects without blind activity replay |
| Transactional execution storage beside the work graph | One transaction could commit related issue/execution fields and simplify retained capture                         | Migrate native KV records, unknown/additive fields, legacy originals, revisions and every writer; handle concurrent old/new processes, rollback, backup and native session associations                                                |

A deferred/token completion would remain insufficient authorization by itself:
plan/merge/finishing approvals must still match the current human actor, native
form, generation and exact content. Similarly, a database transaction cannot
atomically include a remote push or a native prompt; their explicit admitted,
uncertain and reconciled outcomes must survive either migration.

A future engine/storage change should be separately scoped around a measured
operational need. Its acceptance would include import/export and rollback of old
records, mixed-process exclusion, crash windows before/after native admission and
publication, and unchanged human gates. The new ports provide that seam now;
this refactor does not make a future migration a prerequisite for completion.

The live workspace uses CopilotKit's public `v2/context` and `v2/headless`
interfaces: `WorkspaceProvider` owns one deferred `CopilotKitCoreReact` connection,
render-tool notifications and context, while the observation owner detaches its
own agent subscription. Native OpenCode remains the only model/tool executor.
The main v2 web provider also wires unrelated MCP/sandbox/Intelligence renderers;
measured initial graphs kept those and Markdown eager even with lazy app leaves.
The small application context adapter therefore uses the documented custom-provider
contract, not private package paths or copied SDK implementation. The existing
shared Textarea/Button primitives own the native admission form, preserving Enter,
Shift+Enter, IME composition and explicit Stop semantics. No attachment/command
feature was configured on the prior composer.

Markdown uses the same pinned Streamdown renderer directly behind a content
boundary, preserving its supported code/theme/table/math/diagram facilities.
The finder loads on first open and remains mounted afterward to retain its filters;
lead history, inspector, report and diff capabilities load on demand. No timer
hides eager work beyond a byte-measurement window.

Native `work_list` and `work_status` also use the retained capture owner. Listing
reuses one captured issue/execution/diagnostic bundle; an explicitly requested raw
backup joins that capture. Status captures its selected issue, execution and SQL
history together, then observes Git, OpenSpec and native sessions after releasing
coordination. Their additive `retained_source` identifies the graph revision,
capture time and applicable execution revision. Outcome closure uses the captured
issue rather than rereading it after native observation. Semantic failures such as
a missing issue retain their original classification; only exhausted coherence
contention/deadlines become temporary observation unavailability.

### Immutable report file ownership

`workflow/report-files.ts` concentrates the physical protocol used by
`ReportDocuments` and `ReportExports`: owned directory/file containment, bounded
regular-file reads, digest/size identity, exclusive flushed staging, no-replacement
publication, occupied-byte reconciliation and verified scratch retirement. Before
this seam, both owners coordinated these steps and interpreted filesystem evidence.
They now choose a destination/size policy and provide content identity plus content
or retained staging. JSON supplies its durable receipt effect as the cleanup barrier;
the file module does not interpret that receipt or advance execution.

Each physical invariant has one implementation and live-filesystem caller-interface
coverage in `report-files.test.ts`. Domain tests separately prove interrupted JSON
receipt recovery, stale-generation refusal and HTML-existing-before-export-receipt
recovery. Authorization, locks, generation and JSON/export semantic identity remain
with the publication owners. Matching files are reusable facts; conflicting files
and changed scratch are preserved. There is no generic workflow engine, new store
or change to legacy Markdown/HTML publication.

Admission returns the retained execution or the next lifecycle action to
Advancement. Advancement holds the ticket operation through start, recovery,
checkpoint evaluation and correction. Recovery can request a checkpoint or an
approved Apply handoff with its verified project. Finishing runs synchronization
through the existing checks, specification and session owners. Leads submit
batches to admission and send worker messages through the guarded message command.

### Durable sandbox session evidence

`SandboxHistory` owns complete native-message retention independently of bounded
chat pages. Every manifest write compares its preceding checkpoint under commit
coordination, including the final seal and resume invalidation; a capture cannot
restore a superseded seal. The report observer checkpoints provisional captures;
the lifecycle owner seals history only after native stop confirmation and terminal pagination.
Pause captures remain provisional and preserve native continuation. Suspension
remains possible when capture fails. Retirement requires validated
final receipts for every session sharing an actor, and explicit cleanup retry
recovers missing archives before deletion. Resume invalidates its prior seal.
Stopped/retired history reads controller storage without waking actors. Worker
session lookup caches owner hints only for a coherent retained inventory
revision and rereads the selected record. Peer writes invalidate positive and
negative results; a complete scan checks duplicate and unreadable claims before assigning a transport. See
[history and native acceptance](verification/worker-history.md) for the protocol,
compatibility boundaries and reproducible verification command.
