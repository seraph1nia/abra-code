# work-visibility Specification

## Purpose

Make execution outcomes, actionable decisions and preserved deliverables understandable through OpenCrew's existing native ticket views and management tools.

## Requirements

### Requirement: Present waits and next actions explicitly

Ticket views and status tools SHALL distinguish workflow phase, worker activity, external operation, routine wait, actionable failure and unsafe recovery. Each blocker SHALL expose its owner or dependency, relevant evidence and the next clearing action. Normal CI/review waits and contended approval/finish observations MUST NOT appear as recovery failures. A delivery awaiting external confirmation SHALL be labeled unconfirmed or in progress rather than definitively unmerged. A preserved delivery with ordinary cleanup blockers SHALL identify the remaining retirement action separately from the delivered result.

#### Scenario: Ticket awaits CI

- **WHEN** a delivered ticket is waiting on a named check
- **THEN** the operator sees the check reason and next observation rather than a generic recovery-required label

#### Scenario: Execution has stale ownership evidence

- **WHEN** mutation is stopped because the owned identity cannot be verified
- **THEN** the ticket remains visible under attention with the identity conflict and a recovery action

#### Scenario: Merged delivery awaits file disposition

- **WHEN** a PR delivery receipt proves preservation and ordinary files block retirement
- **THEN** the view identifies delivery as verified, cleanup as blocked with retained path evidence and next action, and issue closure as pending

### Requirement: Preserve unresolved decisions in the work surface

The browser work surface and Supervisor tools SHALL expose open questions and their answer owner independently of the latest status message. Browser summaries SHALL show concise typed question/owner/status cards, with answer and disposition history on demand. Decision answers MUST use authorized controller/native-form routes and MUST NOT be inferred from navigation or read-only observer requests.

#### Scenario: Worker update follows a question

- **WHEN** a worker reports progress after opening a question
- **THEN** the ticket still shows the unresolved question and who owes its answer

#### Scenario: Decision is resolved

- **WHEN** a decision is answered, cancelled or superseded
- **THEN** its disposition remains inspectable as history and it no longer appears as an open question merely because the record exists

### Requirement: Present policy-appropriate plans and deliverables

Full-spec tickets SHALL retain browser planning/task views. Research tickets SHALL expose the report and evidence without fictional implementation-task progress. Lightweight tickets SHALL expose their recorded scope and verification/review evidence. Report and revision history SHALL remain accessible after worktree removal and service restart. Archived planning evidence SHALL be read from verified retained archive/commit references when available; unavailable documents SHALL state the reason and preserve other task evidence.

#### Scenario: Research ticket is opened after retirement

- **WHEN** an operator opens a completed research ticket whose worktree is gone
- **THEN** the retained report is readable with its source base, limitations and follow-on links

#### Scenario: Lightweight ticket has no OpenSpec directory

- **WHEN** a lightweight ticket's plan view is opened
- **THEN** it displays accepted scope and approval status without reporting missing full-spec artifacts as a failure

#### Scenario: Completed plan has no readable retained document

- **WHEN** an archived task has no verified accessible planning document
- **THEN** the interface states that availability limit rather than asking the user to select a nonexistent artifact and still exposes the task's retained scope, outcome and reports

### Requirement: Explain compute and resource capacity separately

Readiness and operator views SHALL distinguish active-worker limits, role limits, retained-resource limits and dependency blocks. Releasing active capacity MUST NOT make the UI imply that an issue claim or preserved resource was released.

#### Scenario: Worker capacity is available but retained limit is full

- **WHEN** repository setups in preparation occupy all execution slots and worker turns are idle
- **THEN** queued work displays the execution-slot blocker and its owners. Work → Capacity shows used and configured slots globally and for the selected repository. The waiting task links to that scope.

### Requirement: Retain native observer behavior

The observer SHALL remain read-only, use host theme/navigation primitives and preserve bounded lazy reads, keyboard navigation and retained offline snapshots. New schema/record failures MUST remain visible without making unrelated tickets or historical reports disappear. Expected read errors SHALL preserve other valid views and be distinguished from loss of the service connection. Request-local reuse of observations MUST NOT hide newer committed state from subsequent requests or supply cached authority to a mutating controller action. Stale or inactive native forms SHALL remain visible for reconciliation even when zero active attention items exist, switching browser tabs MUST NOT unmount mounted inbox views, and root and route error boundaries SHALL present recoverable diagnostics instead of blank screens.

#### Scenario: Disconnected observer has pending decisions

- **WHEN** the observer loses its connection
- **THEN** it keeps the last snapshot, marks freshness unavailable and does not imply that cached approval or progress information is current

#### Scenario: One record cannot be decoded

- **WHEN** a ticket contains an unsupported durable record
- **THEN** the observer shows its diagnostic while valid tickets and navigation continue to work

#### Scenario: One document read is unavailable

- **WHEN** a declared unavailable-resource error is returned for a selected planning document
- **THEN** the ticket snapshot and other valid views remain usable without claiming that the native service is disconnected

#### Scenario: Later read observes a new commit to work state

- **WHEN** a decision or execution changes after an observer request finishes
- **THEN** a subsequent observer request reads the newer committed state rather than reusing a previous request's cached authorization or readiness evidence

#### Scenario: Only stale forms remain in attention

- **WHEN** the workspace has no active forms or permissions but retains an inactive stale form
- **THEN** the attention view still displays the stale form and its reconciliation notice instead of an empty state

#### Scenario: User switches browser tabs while inspecting the inbox

- **WHEN** the browser tab becomes hidden and later visible again while an inbox list or item sheet is open
- **THEN** the inbox preserves its mounted view and open selection without unmounting on tab hide

#### Scenario: Lazy capability or route fails during rendering

- **WHEN** a route or lazily loaded interface module throws during load or render
- **THEN** an error boundary displays an actionable recovery state instead of a blank screen

#### Scenario: Current detail changes within one phase

- **WHEN** a selected worker transcript or decision changes without a workflow phase or control-generation change
- **THEN** committed invalidation or the bounded fallback refreshes the selected evidence without requiring a tab switch or replaying a mutation

### Requirement: Refresh committed work through native invalidations

The observer SHALL react to native invalidations for committed work changes in its OpenCrew home, including decision, report, registration and execution changes that need not produce a session-execution event. Invalidations SHALL be emitted only after the relevant durable commit, coalesced for bounded refresh and scoped to the correct home/locations. A transient post-commit coordination failure SHALL retain pending change scopes for bounded-delay retry while the publisher is live. They SHALL carry no mutation authority. Subscription loss, missed events or event-publication failure MUST remain recoverable through periodic reads and refresh after subscription/reconnection.

#### Scenario: Decision changes without worker activity

- **WHEN** a retained decision is resolved without a new worker execution event
- **THEN** the work view refreshes from committed data through the native invalidation path

#### Scenario: Unrelated home emits an event

- **WHEN** the client receives a work invalidation belonging to another OpenCrew home
- **THEN** the event does not select, mutate or refresh work for the current home

#### Scenario: Observer misses a notification

- **WHEN** the event subscription ends or a commit's notification is lost
- **THEN** periodic observation and refresh after reconnection eventually present the committed change without replaying a lifecycle action

#### Scenario: Publication fails after a durable mutation

- **WHEN** the durable action succeeds but its invalidation cannot be published
- **THEN** the action remains committed and is not reported as an uncommitted mutation that must be repeated solely because notification failed

#### Scenario: Coordination fails with more changes pending

- **WHEN** a publisher has taken a committed scope, the coordination barrier fails transiently and more scopes arrive during retry
- **THEN** publication resumes after a successful barrier and covers all affected scopes, coalescing them where appropriate
- **AND** closing the publisher during backoff cancels the retry without replaying the committed mutation

### Requirement: Display native running and queued session state

Worker activity SHALL use server-observed native session and pending-prompt state within read-only browser work views. Known queued prompts SHALL remain distinguishable from idle workers, including when a worker is not selected for inspection. Missing or failed synchronization MUST NOT be presented as authoritative idle state, and display data MUST NOT determine controller admission, approval or stop confirmation. Synchronization MUST NOT open a worker conversation or expose a worker composer.

#### Scenario: Worker has a queued prompt

- **WHEN** a managed session has pending native prompt admission but no running provider turn
- **THEN** its work view indicates queued activity rather than presenting it as idle

#### Scenario: Newly discovered worker is off screen

- **WHEN** a new managed session appears while its inspection is not selected
- **THEN** the observer synchronizes its native status and pending state without opening worker tabs or stealing focus from Abra

#### Scenario: Session synchronization fails

- **WHEN** worker status cannot be synchronized
- **THEN** the observer marks the presentation unavailable or stale rather than inferring confirmed worker quiescence

### Requirement: Inspect workers without opening another conversation

AbraCode's browser work surface SHALL expose worker role, native activity, model selection, progress, decisions, reports and available bounded transcript evidence through read-only inspection. Transcript history SHALL be reachable through bounded pagination when retained; tool bodies SHALL expand on demand. Worker selections and worker-related commands SHALL open this inspection rather than a native worker chat composer, and discovery MUST NOT create worker conversation tabs. Conversation navigation SHALL lead to Abra. Missing or retired worker evidence SHALL be labeled unavailable without inventing a transcript, and inspection MUST NOT submit prompts or advance lifecycle state.

#### Scenario: User selects a worker

- **WHEN** the user selects a worker from a ticket or worker command
- **THEN** the interface opens read-only worker inspection and preserves Abra as the conversational entry point

#### Scenario: New worker is discovered

- **WHEN** a refresh discovers a newly created managed worker session
- **THEN** activity is synchronized without opening or focusing a worker conversation tab

#### Scenario: Transcript is unavailable

- **WHEN** selected worker evidence cannot be loaded or was not retained
- **THEN** inspection labels its availability and keeps other ticket information usable

#### Scenario: User needs to give new instructions

- **WHEN** the user follows the conversation action from a worker inspection
- **THEN** navigation opens Abra and no input is forwarded to the worker as an observer side effect

#### Scenario: More transcript history is retained

- **WHEN** a selected session has visible retained messages beyond the initial inspection page
- **THEN** the user can request earlier bounded pages under the same issue/session ownership checks without opening a worker composer

### Requirement: Delivery tools expose independent evidenced outcomes

Supervisor approval, finish and status tools and browser task detail SHALL expose consistent independent observations for matching human approval, delivery preservation, cleanup and issue closure. Observations SHALL identify their execution generation, delivered-content identity when available, observation time and relevant evidence availability. A recorded approval MUST NOT imply merge completion; a forge-reported merge without verified preservation MUST NOT imply retirement is safe; completed delivery MUST NOT imply issue closure. Busy or stale observations MUST state their limits. Successful classified waits SHALL retain the native success envelope while explicitly identifying what remains incomplete. Rejected authorization, stale content, unsafe ownership, uncertain effects and unexpected defects MUST retain their native failure semantics; available committed stage evidence SHALL remain discoverable with the applicable recovery action.

#### Scenario: Approval succeeds before automatic delivery

- **WHEN** merge approval collection returns a persisted matching approval and delivery has not yet been confirmed
- **THEN** the response reports approval recorded and delivery unconfirmed or waiting with a next observation, without claiming that finalization failed or completed

#### Scenario: Merge succeeds and cleanup is blocked

- **WHEN** finish verifies a merge and subsequently finds ordinary unapproved ignored files
- **THEN** its successful classified outcome reports delivery verified, cleanup blocked and closure pending, with the same retained diagnostics available through status and ticket detail

#### Scenario: A native retirement failure follows verified delivery

- **WHEN** retirement fails for an unsafe identity or native removal error after preservation was committed
- **THEN** the native tool remains failed with its actual code and recovery guidance, and the retained delivery evidence stays visible without requiring another merge

#### Scenario: The service restarts between stage transitions

- **WHEN** a status or ticket read occurs after restart with approval and delivery receipts retained but retirement incomplete
- **THEN** the independent outcomes are reconstructed from committed evidence rather than treating the latest tool error or conversation text as the delivery outcome

#### Scenario: A status observation becomes stale

- **WHEN** delivery advances after a previous status response or the service becomes unavailable
- **THEN** subsequent available reads use newer committed evidence and cached views identify their age or unavailable freshness instead of repeating an authoritative awaiting-merge claim

#### Scenario: Preserved branch or research report has no PR merge

- **WHEN** the execution uses branch delivery or a research-only report receipt
- **THEN** its outcome describes the applicable preservation evidence without inventing a GitHub merge or human merge approval

#### Scenario: Compact card precedes full delivery inspection

- **WHEN** a task card summarizes work whose delivery is verified but cleanup remains blocked
- **THEN** its concise state does not claim closure and expanding it reveals the independent approval, delivery, cleanup and closure evidence

### Requirement: Inspect correlated communication without mutation

Authorized management inspection SHALL return bounded message summaries, delivery/acknowledgement distinctions, outstanding requests, source/destination identities, applicable generation, observation time and relevant reply evidence for a work item. It SHALL expose unavailable or uncertain native observations honestly and preserve unresolved requests after worker failure or restart. Browser communication SHALL use compact typed summaries with expandable bodies, reply evidence and disposition history. Native worker inspection SHALL remain read-only, and reads MUST NOT prompt agents, resolve obligations or change lifecycle state. Recovery inspection SHALL preserve required response, admission uncertainty, attempt count and the clearing action.

#### Scenario: Native session is idle with pending inbox work

- **WHEN** a session appears idle while a retained request remains queued
- **THEN** inspection reports queued work rather than presenting the request as answered or the worker as authoritatively quiescent

#### Scenario: Message history exceeds a view bound

- **WHEN** an issue has more messages than one inspection page can display
- **THEN** the response includes bounded results and continuation/total information without silently hiding outstanding obligations

#### Scenario: Reminder is admitted but unanswered

- **WHEN** a recovery prompt is admitted without a correlated answer or required acknowledgement
- **THEN** communication shows the retained attempt and outstanding response without presenting admission or a completed provider turn as a reply

#### Scenario: Worker question already owns a decision

- **WHEN** a retained communication references an existing decision
- **THEN** the interface links to that same obligation and answer owner without creating a second question record

### Requirement: Derive concise aggregate supervision summaries

The browser work surface and Supervisor status route SHALL provide bounded aggregate counts and per-task summaries distinguishing running, pending admission, dependency wait, supervisor decision, human decision, suspected stall, provider failure, validation failure, review failure, delivery/CI wait, unsafe recovery and completed work. These SHALL be projections of existing authoritative phases, native observations, obligations and evidence, with explicit observation time and unknown/stale availability, rather than a separately editable lifecycle. Counts SHALL use a documented mutually exclusive primary classification while preserving additional blockers and exact delivery/cleanup/closure evidence in detail. Fleet and per-repository summaries SHALL distinguish native queued, ready, capacity and dependency waits; completion recency SHALL use retained timestamps with a stated day boundary. Counts and attention coverage SHALL be independent of loaded history pages.

#### Scenario: Abra summarizes several tasks

- **WHEN** some tasks run, another waits for a plan decision and another has retained research findings
- **THEN** the summary identifies counts, meaningful blockers and deliverables with links to evidence without opening every worker conversation

#### Scenario: Evidence is unavailable

- **WHEN** a native observation fails while retained obligations are readable
- **THEN** the summary preserves the obligations and labels native activity unavailable without guessing successful completion or idle state

#### Scenario: Closed-history page changes

- **WHEN** the user requests another page of closed work
- **THEN** aggregate totals and completed-today counts remain based on retained state rather than the visible page

#### Scenario: Attention exists beyond loaded work

- **WHEN** an unanswered request, user decision, failure or configured lead proposal belongs outside the loaded finder page
- **THEN** attention navigation exposes it within declared coverage or clearly reports truncation/unavailability

### Requirement: Observe admission by exact request identity

The workspace SHALL expose read-only admission status for an exact request in its authorized Abra session independently of recent-history limits. A confirmed matching receipt SHALL clear that request's pending composer state. Missing or uncertain evidence MUST NOT authorize automatic resubmission, another message identity or access to another session's receipt.

#### Scenario: Pending receipt falls outside recent history

- **WHEN** a tab resumes with a pending request after more than 100 later receipts have been retained
- **THEN** exact lookup finds its original admitted receipt and clears that pending state without sending input again

#### Scenario: Concurrent tab continues working

- **WHEN** another tab creates later receipts while the first tab awaits acknowledgement
- **THEN** history ordering and pagination cannot prevent the first tab from observing its own exact request

#### Scenario: Receipt response is lost across restart

- **WHEN** admission succeeded but its response was lost before the service or browser restarted
- **THEN** reconciliation uses the original session/request identity and does not create another native prompt

#### Scenario: Receipt cannot be proved

- **WHEN** exact lookup has missing, conflicting or uncertain evidence
- **THEN** the browser retains an explained pending or uncertain state and offers the existing explicit recovery path without inferring admission or replaying input

### Requirement: Reconnect observation after termination

Observation SHALL reconnect after both stream failure and clean closure using bounded retry delays. It SHALL retain the last valid data with an accurate connection state and attempt a fallback refresh at intervals no greater than five seconds while mounted. Disposal MUST stop owned retries and reads without stopping native work or admitting input.

#### Scenario: Native stream ends without an error

- **WHEN** the native observation stream closes successfully while the workspace remains mounted
- **THEN** a new subscription is attempted within the documented retry bound and subsequent native changes become visible

#### Scenario: Events are missed during reconnection

- **WHEN** native state changes while its event connection is unavailable
- **THEN** reconnect or the bounded fallback obtains a fresh authoritative observation without a second browser polling loop

#### Scenario: Browser closes during backoff

- **WHEN** the observer is disposed while a retry or fallback read is pending
- **THEN** its owned work is canceled and no later callback mutates the disposed view or stops native execution

### Requirement: Refresh resources according to changed evidence

Observation SHALL distinguish affected task, transcript, form, admission, presentation, fleet and aggregate resources. It SHALL coalesce bursts and refresh affected mounted reads, including selected resources outside loaded lists. Unchanged fallback observations and freshness-only updates MUST NOT invalidate all work queries, broad change hints SHALL retain safe broad-refresh fallback, and background fallback polling SHALL pause when no observer clients are connected.

#### Scenario: One off-page task changes

- **WHEN** evidence changes for a selected task outside the current finder and bootstrap rows
- **THEN** that task's affected mounted evidence refreshes without refetching unrelated task documents or transcripts

#### Scenario: Workspace remains unchanged

- **WHEN** repeated fallback observations contain no semantic changes
- **THEN** freshness can update without repeated full transcript emissions or redundant mounted resource fetches

#### Scenario: Old invalidation omits affected identities

- **WHEN** an invalidation provides no narrower change scope
- **THEN** the observer uses bounded broad recovery and retains correctness without assuming that no work changed

#### Scenario: Review submission or fleet change occurs

- **WHEN** an observation signals changed presentations, admissions or fleet totals
- **THEN** mounted review and finder queries invalidate and refresh without waiting for an unrelated task mutation

#### Scenario: No browser clients are connected

- **WHEN** all workspace observers disconnect from the local server
- **THEN** the periodic fallback observation timer pauses until a client reconnects

### Requirement: Read selected work without observing unrelated workers

A task-detail request SHALL obtain its task and required related evidence without computing fleet readiness or observing unrelated native workers and leads. Finder results SHALL filter before pagination. Fleet counts and attention SHALL cover their documented population independently of finder pages and retain explicit unavailable or truncated coverage.

#### Scenario: One task is opened in a populated workspace

- **WHEN** a user reads one task among many unrelated retained issues and active workers
- **THEN** the read performs no native session or lead observations for those unrelated tasks and does not compute fleet readiness

#### Scenario: Search result is outside the first retained page

- **WHEN** a title or ID search matches work beyond the first unfiltered page
- **THEN** filtered pagination returns the matching work with accurate total and continuation information

#### Scenario: Finder filter changes

- **WHEN** the user changes repository, status or search filters
- **THEN** complete fleet totals remain independent of the matching page and coverage limits remain visible

### Requirement: Distinguish coherent retained state from live observations

A combined retained-state observation SHALL identify a coherent committed controller view or report that consistency is unavailable after bounded attempts. Native session evidence SHALL carry independent freshness and availability. Cached observations MUST NOT supply authorization to mutations, and unavailable native data MUST NOT imply idle state or completion.

#### Scenario: Controller commits during observation capture

- **WHEN** a controller update overlaps capture of related issue and execution evidence
- **THEN** the response uses a coherent committed capture or a bounded unavailable result rather than presenting an unqualified mixed state

#### Scenario: Native activity changes after retained capture

- **WHEN** a worker changes activity after the retained controller view was captured
- **THEN** its activity observation retains its own freshness and does not claim a single atomic native/controller instant

#### Scenario: Another process continuously changes state

- **WHEN** capture cannot establish consistency within its retry or coordination budget
- **THEN** it returns an explained unavailable observation without holding shared coordination indefinitely or blocking unrelated lifecycle work

### Requirement: Defer inactive capabilities while preserving interaction

The browser SHALL defer optional inactive inspection and report capabilities while preserving chat, drafts, scroll, URL navigation, form bindings, keyboard focus, themes and narrow-screen access. Content-hashed public assets SHALL support immutable caching. Mutable HTML, API and private report responses MUST retain their freshness and isolation requirements.

#### Scenario: User opens an inactive capability

- **WHEN** the user first opens an inspection or report capability that was not needed for initial chat
- **THEN** it loads on demand with an accessible pending or error state and the mounted draft and transcript position remain intact

#### Scenario: Browser reloads an unchanged asset build

- **WHEN** the browser requests a previously cached content-hashed public asset
- **THEN** the supported cache policy permits reuse while current HTML and API observations still receive the required freshness policy

#### Scenario: User navigates on a narrow screen

- **WHEN** a user opens and dismisses inspection at a 375- or 390-pixel viewport using keyboard or pointer controls
- **THEN** content remains reachable, focus returns appropriately and no live form answer or composer draft is lost

### Requirement: Derive actionable attention from unresolved evidence

Browser attention SHALL derive from current human/supervisor decisions, required approvals, unresolved communication, expired/invalid waits, actionable failures and recovery/cleanup blockers. Handled/superseded incidents alone MUST NOT qualify. Each item SHALL identify its owner and next action; dependency/capacity waits SHALL remain distinguishable from human input.

#### Scenario: Plan approval has no separate incident

- **WHEN** a task is awaiting current plan approval but has no decision or attention incident array entry
- **THEN** the user can discover the approval requirement through attention

#### Scenario: Only a handled incident remains

- **WHEN** a task has no actionable obligation or failure and retains only handled/superseded attention incidents
- **THEN** the task does not appear as requiring attention because of those historical records

### Requirement: Discover all work through bounded pages

Work discovery SHALL support repository/state filters, title/ID search and bounded open/closed history with total and continuation information. Search SHALL cover the eligible retained work rather than only loaded browser rows. Active/open work MUST NOT be labeled as proof of native execution. A direct task selection SHALL remain inspectable outside the loaded page.

#### Scenario: More than fifty tasks are closed

- **WHEN** closed work exceeds one finder page
- **THEN** the user can reach subsequent pages and locate matching retained work through search without an agent turn

#### Scenario: Task is selected by a report link

- **WHEN** an artifact links to a retained task outside the current finder page or repository filter
- **THEN** the task can open directly without requiring the user to locate its list page

### Requirement: Present typed review and check summaries

Review/check inspection SHALL show concise typed findings, blocking state, disposition and check outcomes with source/head and observation context. Full evidence, external-validation details and action/history pages SHALL be available on demand. Missing or stale evidence MUST remain explicit and MUST NOT be replaced with an inferred successful result.

#### Scenario: Feedback includes blocking and informational findings

- **WHEN** a task has both blocking and informational PR feedback
- **THEN** the interface distinguishes them and allows expanding their evidence/dispositions without displaying raw records by default

### Requirement: Inspect scoped management evidence

When project leads are configured, browser inspection SHALL expose repository scope, enabled/stopped/recovery state, native availability, outstanding requests, pending proposals and related work. Historical requests SHALL remain distinguishable after disable or scope change. Inspection SHALL preserve current authorization boundaries and route conversational actions through Abra.

#### Scenario: Configured lead has a pending proposal

- **WHEN** an enabled lead has an unanswered request or retained proposal
- **THEN** compact attention/activity inspection exposes it and its related work without raw record browsing or a new management action

#### Scenario: Lead has been disabled

- **WHEN** a lead is disabled with retained request history
- **THEN** the interface shows its disabled state and preserves authorized historical inspection without implying active management

### Requirement: Retire custom terminal work presentation

AbraCode SHALL cease registering its custom terminal sidebar, footer, work panel/route and work-inspection commands. Supported browser inspection SHALL preserve the relevant evidence/navigation behaviors. Native controller/RPC observation, sessions, forms and operational CLI commands SHALL remain available independently of custom terminal rendering.

#### Scenario: Native terminal attaches after upgrade

- **WHEN** the operator uses the supported native attach command
- **THEN** Abra remains accessible without loading AbraCode's removed custom work UI or requiring its renderer dependencies

#### Scenario: Browser observes after terminal removal

- **WHEN** custom terminal presentation has been removed
- **THEN** browser work/session/report reads and committed invalidation continue using their shared backend services

### Requirement: Reconcile complete browser observation sequences

Browser observation SHALL consistently apply validation, epoch/order acceptance, retired-epoch exclusion, baseline repair and scoped invalidation across explicit refresh and live updates. Overlapping recovery requests SHALL share bounded work. Late or stale responses MUST NOT replace newer valid data, revive retired epochs or duplicate input admission.

#### Scenario: Retired epoch returns through an old baseline read

- **WHEN** the browser accepts a replacement epoch and an earlier baseline read later returns the retired epoch
- **THEN** the newer observation remains current without reviving the old epoch or replaying native input

#### Scenario: Explicit refresh overlaps event-driven recovery

- **WHEN** an explicit refresh and a gapped live update both request a baseline before the first read finishes
- **THEN** recovery coalesces bounded work, validates its result against current observation and applies affected-resource invalidation without duplicate recovery loops

#### Scenario: Baseline repair is unavailable

- **WHEN** live observation requires a baseline but the baseline read fails
- **THEN** the last valid observation remains visibly stale or unavailable and a later valid recovery can restore it without resetting drafts, admissions, history or navigation

### Requirement: Dispose browser observation independently of other owners

Disposing browser observation SHALL release its subscriptions, reconnect timers and pending recovery work and prevent late state or invalidation callbacks. It MUST NOT stop native execution, admit prompts or take ownership of drafts, admission reconciliation, history or navigation. Browser recovery MUST preserve the single server-owned periodic fallback.

#### Scenario: Browser observation is disposed during recovery

- **WHEN** its view is unmounted while a baseline read or reconnect delay is pending
- **THEN** owned work is released and subsequent completion cannot update the disposed view, invalidate queries or stop native work

#### Scenario: Connection recovers while independent UI state exists

- **WHEN** live observation reconnects while an unsent draft, pending admission and inspected resource already exist
- **THEN** recovery restores observation without submitting the draft, duplicating admission, dropping retained history or changing navigation

#### Scenario: Live updates temporarily stop

- **WHEN** the browser remains mounted but no native change events arrive
- **THEN** existing server fallback continues providing bounded freshness without a new independent browser polling loop

### Requirement: Capture each generated widget's selection independently

Each generated work widget SHALL retain its own explicit or unfiltered selection and live/snapshot mode. Capturing one surface SHALL satisfy the union of its bounded data requirements. A sibling widget or navigation link MUST NOT narrow another widget's population. Required explicit identities exceeding the capture budget MUST be refused before publication.

#### Scenario: Snapshot table shares a surface with a task-specific link

- **WHEN** two tasks are observed and an unfiltered snapshot table shares a surface with a report link for only one task
- **THEN** the table captures both tasks and the link retains its own target without narrowing the table

#### Scenario: Widgets use different task filters and modes

- **WHEN** a surface combines unfiltered snapshot work, an explicitly filtered snapshot summary and explicitly filtered live work
- **THEN** each widget resolves its own selection and mode while required captured rows are deduplicated without dropping another widget's requested data

#### Scenario: Explicit requirements exceed the capture bound

- **WHEN** valid individual widgets collectively require more distinct explicit task identities than the supported surface capture budget
- **THEN** publication returns a bounded limit diagnostic and preserves the previous valid surface instead of silently omitting required tasks

### Requirement: Resolve generated live references independently of loaded pages

A generated live widget SHALL resolve its explicitly requested authorized tasks independently of loaded finder, transcript and closed-history pages. Resolution SHALL use bounded summary reads and SHALL NOT load unrelated worker evidence or admit native input. Current values MUST NOT be substituted from a captured snapshot under a live label.

#### Scenario: Referenced closed task is outside the loaded history page

- **WHEN** a valid generated live widget selects a retained closed task outside the workspace's first closed-history page
- **THEN** that task's current summary is rendered without paging the finder or loading unrelated worker transcripts

#### Scenario: Same task appears in multiple mounted widgets

- **WHEN** several mounted generated widgets reference the same task
- **THEN** bounded resolution reuses the current summary observation rather than multiplying identical per-widget reads

#### Scenario: Explicit task cannot be resolved

- **WHEN** a requested task is missing, unauthorized or unavailable
- **THEN** the affected widget identifies unavailable requested data without revealing foreign evidence or reporting an authoritative empty population

### Requirement: Expose generated binding coverage accurately

Generated widgets SHALL distinguish observed rows, requested identities, unavailable data and truncation. Unfiltered summaries SHALL identify their documented population and bounded coverage independently of loaded history pages. Counts computed from incomplete data MUST be labeled partial or unavailable. Missing historical coverage MUST be labeled unknown rather than inferred as complete.

#### Scenario: Unfiltered view exceeds its row budget

- **WHEN** an unfiltered table or summary covers more tasks than can be returned within its binding budget
- **THEN** it reports its returned coverage and known total or explicit unknown total, and any subset count is labeled partial

#### Scenario: Valid reference remains outside the default workspace snapshot

- **WHEN** the workspace's default rows omit an explicitly requested task while a binding-specific read is pending
- **THEN** the widget shows pending or unavailable coverage instead of a zero count labeled as the complete live work graph

#### Scenario: Legacy surface has no coverage evidence

- **WHEN** a supported retained surface contains captured rows without explicit coverage metadata
- **THEN** its original rows remain readable with unknown coverage and are not silently supplemented from current work

### Requirement: Refresh generated bindings without replacing their source mode

Mounted live bindings SHALL refresh for affected task or broad-recovery invalidations, including off-page tasks. Failed refreshes SHALL preserve last valid rows with a stale label. Snapshot bindings SHALL remain captured values. Late responses for replaced selections MUST NOT overwrite the active binding, and disposal MUST release owned reads.

#### Scenario: Off-page referenced task changes

- **WHEN** a scoped change names a task used by a mounted live widget but absent from loaded finder rows
- **THEN** that binding refreshes to current evidence without refreshing unrelated planning documents or changing captured sibling widgets

#### Scenario: Live binding refresh fails

- **WHEN** the latest summary read fails after a successful live observation
- **THEN** the previous rows remain visible with stale or unavailable freshness and cannot be presented as a successful current zero

#### Scenario: User switches the surface during a slow read

- **WHEN** the selected surface revision or its requested identities change before an earlier summary read finishes
- **THEN** the earlier response cannot replace the new binding and closing the view releases its owned observation work

### Requirement: Preserve custom-choice text during native form editing

Native custom multiselect editors SHALL retain raw text, line breaks and caret behavior while the user edits. Submission SHALL normalize supported selections and custom lines into the existing answer format and validate the result. Observation refresh and collapsed attention MUST preserve edits for the same active binding; a replacement binding SHALL reset them.

#### Scenario: User types two custom choices

- **WHEN** the user types a custom value, presses Enter and types a second value
- **THEN** the editor retains both lines and permits further insertion and deletion without removing the newline or moving the caret unexpectedly
- **AND** submission contains both nonempty choices in the existing answer shape

#### Scenario: User pastes repeated and empty lines

- **WHEN** custom text contains duplicate lines, blank lines and selected predefined choices
- **THEN** editing preserves the raw text until answer preparation
- **AND** the submitted values remove empty entries and duplicates while preserving the first occurrence order and definition-specific validation

#### Scenario: Same form is refreshed or replaced

- **WHEN** observation refreshes the same active form binding or later replaces that binding
- **THEN** the same binding retains its edits across refresh and attention collapse, while the replacement starts from its own defaults

### Requirement: Display and submit date-time defaults consistently

Native date-time fields SHALL display supported defaults and make their timezone interpretation visible. Offset-bearing defaults SHALL display the same instant in browser-local time and submit their original value if untouched. Edited valid values SHALL serialize with an explicit offset or UTC. Invalid or impossible local times MUST produce an inline error rather than silent normalization.

#### Scenario: Offset-bearing default is shown

- **WHEN** a date-time field defaults to `2026-11-16T10:00:00Z` in an Amsterdam browser
- **THEN** the input displays the corresponding local date and time with its timezone identified
- **AND** submitting without editing retains the exact original default rather than an empty or shifted value

#### Scenario: User edits a date-time

- **WHEN** the user changes a date-time in a browser with a non-UTC timezone
- **THEN** the visible local value and submitted explicitly zoned timestamp identify the same instant
- **AND** ordinary date-only fields retain their date-only semantics

#### Scenario: Local time does not exist

- **WHEN** a user enters an invalid date-time or a local time skipped by a daylight-saving transition
- **THEN** submission identifies the field error without shifting it to another time or losing other form edits

#### Scenario: Supported default has no timezone

- **WHEN** a supported existing date-time default has no offset
- **THEN** it remains visible under the documented local-time interpretation and an untouched submission preserves the original value

### Requirement: Retry derived presentation assets by exact identity

Derived diagram requests SHALL share pending work for the same exact authorized resource and expose pending, success, failure and retry states. Retry and evidence refresh SHALL retry failed preparation for the selected identity without reloading the application. A late result MUST NOT replace another selected revision. Reader detachment MUST release owned work without stopping native execution.

#### Scenario: Preparation fails temporarily

- **WHEN** diagram preparation fails and the reader retries it or refreshes its containing evidence after service recovery
- **THEN** preparation runs again for the same selected surface revision or report request/hash and replaces the local error on success
- **AND** retained source and unrelated widgets remain readable throughout

#### Scenario: Two placements request the same resource

- **WHEN** two mounted placements need diagrams from the same exact retained resource
- **THEN** they share pending preparation and compatible retained results instead of issuing duplicate concurrent reads

#### Scenario: Selection changes before preparation completes

- **WHEN** the reader selects a different resource or revision while preparation is pending
- **THEN** the late result cannot populate the new selection and detachment releases that reader's subscription
- **AND** another reader of the original identity can still receive its result

#### Scenario: Reader retries viewing

- **WHEN** a reader refreshes or retries a generated view
- **THEN** no prompt, tool replay, live snapshot recapture, report publication or workflow transition is admitted

### Requirement: Keep explicit export status consistent with its request

The export UI SHALL present pending, failure and successful download/preview state from the selected explicit export request. An unsuccessful attempt MUST retain the canonical JSON and offer a same-document retry. Preview visibility SHALL remain a local preference and MUST NOT be mistaken for export completion or publication authority.

#### Scenario: Export fails then succeeds

- **WHEN** an explicit export fails and the reader retries successfully
- **THEN** its pending/error display follows the current attempt and the resulting links refer to that document and verified exporter identity

#### Scenario: Reader changes the selected report

- **WHEN** a different exact report is selected while an export is pending
- **THEN** the previous result cannot appear as the new report's export or change its local preview state

### Requirement: Isolate composer interaction from unchanged transcript rendering

Editing the composer SHALL NOT rerender unchanged historical message contents or rebuild their presentation associations. Growing history SHALL remain readable and navigable without silently dropping messages or mounted edits. Streaming, history loading and layout changes SHALL preserve message identity, tool ordering, scroll anchors and current native admission behavior.

#### Scenario: User types in a long conversation

- **WHEN** the user enters 100 characters with 1,000 retained messages loaded
- **THEN** unchanged historical message-content render counts do not increase because of composer edits
- **AND** typing admits no request and the session-scoped draft remains recoverable

#### Scenario: One assistant message streams

- **WHEN** the latest assistant message receives a text or tool update
- **THEN** that message updates without rerendering all unchanged historical message contents or changing native part order

#### Scenario: User reads older content

- **WHEN** earlier pages are loaded and the reader scrolls, uses browser find or focuses historical controls
- **THEN** historical content remains reachable with preserved edits and the reader's position is maintained
- **AND** offscreen rendering optimizations do not hide content from assistive technology or turn read actions into native submissions

### Requirement: Refresh visible age indicators when deadlines pass

Mounted review evidence SHALL update its stale or due label when the displayed observation deadline passes, without waiting for unrelated user input. Age indication SHALL describe retained evidence and MUST NOT synthesize new native observations, change check outcomes or start an additional network polling loop.

#### Scenario: Review observation becomes stale while idle

- **WHEN** the next-check deadline passes while the reader leaves the evidence open
- **THEN** the stale label appears through the existing observation or local clock mechanism without requiring a keystroke
- **AND** closing the view disposes its owned clock work

### Requirement: Discover contextual planning reviews

The app SHALL expose published reviews in their producing conversation and alongside the corresponding planning document or generated surface. Associations SHALL use retained native identities. Observation and navigation MUST NOT submit feedback or change work state.

#### Scenario: Open a plan with a review

- **WHEN** a user opens a planning document with a published review
- **THEN** the exact review is available beside the document and shares its draft with the conversation presentation

### Requirement: Finder page work is limited to selected rows

A finder read SHALL return the requested page, exact matching count and continuation with existing filter semantics. Rows SHALL sort by ascending priority and then ascending bytewise issue ID, independently of locale. The read SHALL hydrate issue evidence only for returned rows and their required relations. Serving a page MUST NOT load or sort the full matching ID set in the application, recompute fleet readiness or observe unrelated native sessions.

#### Scenario: One page is read from a large retained population

- **WHEN** a user loads a page from a large graph or changes repository, status or text filters
- **THEN** returned rows, readiness annotations, matching count and continuation agree with the defined finder order and filters
- **AND** the read materializes only page rows and their required evidence even when counting matches requires scanning stored entries

#### Scenario: Priority ties span pages

- **WHEN** matching issues with equal priority include supported IDs of different case or punctuation on both sides of a page boundary
- **THEN** repeated reads against the same graph state return bytewise issue ID order across locales, without skips or duplicates

#### Scenario: An existing graph is upgraded

- **WHEN** the service upgrades a supported graph containing mixed-case historical IDs and resumes issue creation or batch retries
- **THEN** existing and newly created issues participate in the same bytewise tie order, and issue identities, dependency relationships, events and retry receipts retain their meaning

### Requirement: Finder and fleet observations retain their own freshness

Finder rows and page metadata SHALL describe a coherent retained graph observation or an explicit unavailable result. Fleet totals SHALL retain independent source freshness and population coverage. A finder request MUST NOT wait for a new fleet calculation, and stale, partial or unavailable fleet results MUST NOT appear current and complete.

#### Scenario: Fleet refresh falls behind a graph commit

- **WHEN** a graph commit changes the result set while fleet aggregation is pending
- **THEN** a finder read can return a coherent page from the new graph revision
- **AND** the fleet view keeps its last valid evidence with appropriate freshness or reports it unavailable

#### Scenario: A commit overlaps page capture

- **WHEN** relevant retained state changes between reading page metadata and collecting the evidence for its rows
- **THEN** the finder returns one coherent capture after bounded retries or an explained unavailable result without advancing lifecycle state

### Requirement: Expose only committed generated surface revisions

A new generated layout SHALL become visible across workspace listings, exact reads, transcript attachments and snapshot saving only after its revision and required originating message association are durable and publication commits. Readers SHALL retain access to earlier committed revisions during replacement. Observation MUST be read-only.

#### Scenario: First publication stops after writing the revision

- **WHEN** a first revision has been reserved and written but its association or final commit is pending
- **THEN** the workspace offers no current layout, usable attachment or save for that revision, and an exact read reports it unavailable or pending

#### Scenario: Replacement pauses after its association is written

- **WHEN** revision two has its association but the final publication commit is pending
- **THEN** revision one remains current and eligible for an otherwise valid save, while revision two is unavailable in all public reads and actions
- **AND** once revision two commits, it becomes current, its exact attachment resolves, and the first revision remains historically readable

#### Scenario: Recovery retries the original native call

- **WHEN** restart or same-input retry reconciles an interrupted publication
- **THEN** it publishes the original captured layout, revision and call association exactly once, and a later retry of an older committed call preserves the newer current revision

#### Scenario: A supported older layout is opened

- **WHEN** an installation retains a valid old completed head, a head pending replacement, or a legacy latest-only layout
- **THEN** completed revisions and provable predecessors remain readable, pending replacements stay hidden until recovery commits, and latest-only layouts expose only their recorded revision and proven provenance

### Requirement: Bound repeated supervisor checks within one workspace observation

A read-only workspace observation SHALL check the current central supervisor once for the requested combination of recent receipts, generated surfaces, message attachments and projects. Section count MUST NOT multiply assignment-discovery scans. Scope-specific refreshes SHALL read only the requested sections. Subsequent observations and actions SHALL obtain fresh authorization.

#### Scenario: Fallback requests all four sections

- **WHEN** the periodic fallback requests all four sections in a populated workspace
- **THEN** those reads perform at most one supervisor assignment-discovery scan in total and return their existing authorized values, bounded windows, diagnostics and message associations

#### Scenario: Only receipt evidence changed

- **WHEN** the observer requests only recent receipts
- **THEN** it reads the receipt section and retains the previously observed values for the other three sections without fetching them

#### Scenario: Session eligibility changes after a successful observation

- **WHEN** the previous reader has ceased to qualify as the central supervisor and requests another observation or submits a guarded action
- **THEN** the request is checked against current authority and refused before protected data is returned or an action is admitted

### Requirement: Retain browser request identity before dispatch

Chat submission, interactive review feedback and saving a generated snapshot SHALL durably retain the exact request identity and input in the browser before dispatch. Reload or a lost response SHALL preserve the pending request for its original session and selection. Each action SHALL reconcile using its own receipt or explicit same-input retry.

#### Scenario: Browser storage rejects the initial snapshot save

- **WHEN** the operator selects Save snapshot and the browser cannot persist the request
- **THEN** the snapshot and task selection remain open, the browser sends zero save requests, and the operator sees that storage must be available before retrying

#### Scenario: Save succeeds but its response or local result write is lost

- **WHEN** the operator reloads and explicitly retries that snapshot save
- **THEN** the browser reuses the original request ID, task, surface, revision and other submitted inputs and recovers the original report
- **AND** choosing to save another snapshot after completion can create a distinct request

#### Scenario: Chat or feedback is pending after reload

- **WHEN** a session resumes with an existing pending chat submission or review response
- **THEN** the matching action restores its original input, checks its exact receipt and keeps missing or uncertain evidence pending without automatic resubmission

### Requirement: Bound ticket-scoped worker inspection to the selected execution

When a reader supplies both an issue and a worker session, inspection SHALL resolve membership from that issue's retained execution without enumerating other executions. It SHALL consult native worker evidence only for a session belonging to the selected issue and SHALL preserve the distinction between missing membership and unavailable native evidence.

#### Scenario: Inspect a worker in a populated workspace

- **WHEN** a reader inspects a current worker of one ticket among many retained executions
- **THEN** inspection returns the selected worker's role and available native evidence with zero fleet scans and zero unrelated session reads

#### Scenario: Inspect a previously assigned worker

- **WHEN** the selected execution retains the session and role in correction or synchronization history and the native session is available
- **THEN** inspection returns the recorded historical role and the selected session's evidence using only that ticket's execution

#### Scenario: Session belongs to a different ticket

- **WHEN** the selected execution has no assignment for the supplied session
- **THEN** inspection refuses the lookup as not found before reading that native session, with zero fleet scans

#### Scenario: Native evidence cannot be read

- **WHEN** the selected execution identifies the worker and reading that native session fails
- **THEN** inspection reports the worker as unavailable without searching other tickets or substituting evidence from another session

### Requirement: Read a ticket overview independently of planning evidence

Opening or refreshing Overview SHALL return ticket status, description, supervision, blockers and available outcomes without running OpenSpec commands, reading planning document bodies or enumerating live or archived plan paths. Selecting Plan SHALL load policy-appropriate planning evidence independently. Direct ticket URLs and existing full-detail consumers SHALL retain access to their documented evidence.

#### Scenario: Overview opens directly on an active full-OpenSpec ticket

- **WHEN** a user opens an off-page ticket by URL or refreshes Overview after a task invalidation
- **THEN** the inspector presents the ticket with zero planning commands, plan directory listings, archive walks or proposal reads

#### Scenario: User selects Plan

- **WHEN** the user switches from Overview to Plan or opens an existing Plan bookmark
- **THEN** the inspector loads the selected ticket’s applicable progress, proposal, document list or selected document, including verified archive evidence for retired work
- **AND** lightweight and research tasks show their retained scope without running OpenSpec

#### Scenario: Planning evidence is slow or unavailable

- **WHEN** a Plan read stalls or fails and the user returns to Overview or selects another ticket
- **THEN** Overview remains usable and a late result cannot overwrite the newer selection
- **AND** Plan reports unavailable planning evidence when reopened

### Requirement: Keep the developer's chosen work in focus

The workspace SHALL offer one resizable desktop canvas and an equivalent narrow-screen view beside the persistent Abra conversation. Chat cards, supported generated-view links, finder entries and verification links SHALL open the same owned resources. Background activity SHALL leave the developer's current selection in place.

#### Scenario: Another task completes during review

- **WHEN** a developer is reading a diff and another task publishes a result
- **THEN** the result can be opened explicitly while the current diff, reading position and draft stay available

#### Scenario: A developer returns through browser history

- **WHEN** the developer opens a result from a chat card and uses Back or restores an existing issue bookmark
- **THEN** the corresponding canvas selection is restored, including on narrow screens with keyboard navigation

### Requirement: Inspect the evidence for one change

The verification view SHALL connect the task's accepted scope, changes, check outcomes, independent findings and current next decision through attributable sources. Each result SHALL distinguish the observed revision, missing evidence and freshness. Full-spec, lightweight and research tasks SHALL show evidence appropriate to their workflow.

#### Scenario: A new edit follows a passing recheck

- **WHEN** the developer opens the canvas after another edit supersedes the tested content
- **THEN** the earlier pass remains inspectable with its source and the later edit has no confirmed passing result until matching evidence exists

#### Scenario: Only some evidence is available

- **WHEN** a screenshot is available but a relevant check or independent finding is missing
- **THEN** the developer can inspect the screenshot and see which proof remains unavailable
- **AND** a research report or lightweight fix shows its actual scope without fabricated implementation tasks

#### Scenario: Inspecting a decision beside its evidence

- **WHEN** the developer opens a decision from a verification result
- **THEN** they can inspect its evidence and reach the current bound form, which revalidates the decision on submission
- **AND** a stale decision cannot authorize a later generation

#### Scenario: Working while a check is in progress

- **WHEN** check or decision state changes while the relevant canvas is open
- **THEN** the compact summary updates from observed state without requiring a message to Abra, and large evidence loads only for the inspected resource

### Requirement: Open tool evidence from verification results

When available, the canvas SHALL offer an owned retained trace produced by the target repository, a file or symbol reference, or a versioned documentation source supplied by a worker. The result SHALL identify its source and expose missing or unsupported evidence locally.

#### Scenario: A repository produces a Playwright trace

- **WHEN** a scoped verification run retains an existing trace and the producing worktree retires
- **THEN** the developer can retrieve that specific trace from its result and inspect it with a compatible viewer

#### Scenario: A worker cites code and library documentation

- **WHEN** a worker supplies an owned file or symbol location and a versioned documentation link
- **THEN** the result exposes the location and named version or source, and labels an unavailable historical location without substituting the current checkout

#### Scenario: No optional tool produced an output

- **WHEN** the repository produces no trace or the worker has no lookup integration
- **THEN** the other verification results remain usable without tool installation

### Requirement: Reach a pending human decision from compact attention

The workspace SHALL keep current human obligations discoverable from a compact count and a Review next action when an answer is available. Developers SHALL be able to reach every listed obligation, distinguish partial coverage, and resume edits for the same native form binding. Read history SHALL remain separate from unresolved attention.

#### Scenario: Several items need attention while reading

- **WHEN** two actionable decisions and an informational recap are available
- **THEN** the transcript stays in place, Review next opens an actionable decision, and reading the recap or inspecting a decision leaves unresolved obligations counted

#### Scenario: Resume or supersede a native answer

- **WHEN** a developer edits a native answer, collapses attention, inspects evidence, and reopens the same binding
- **THEN** the answer retains its edits and submission revalidates the binding
- **AND** if the binding has been superseded, the replacement is distinguishable and the earlier edits cannot answer it

### Requirement: Open the evidence named by a link

The canvas SHALL lead with the selected resource and show its task context when applicable. A compact section switcher SHALL preserve access to the other work views. Links to an exact finding, file, plan passage, or report SHALL open that owned target or explain its unavailability. Existing task bookmarks, browser history, focus return, and the single composer SHALL remain usable.

#### Scenario: Follow a finding into a diff

- **WHEN** a developer opens a finding with a verified issue, finding revision, and attributable changed-file reference
- **THEN** the finding is visible immediately and its file action opens that file in the diff viewer
- **AND** Back restores that finding, and reload restores the selected target

#### Scenario: Evidence lacks a file or has moved

- **WHEN** a finding lacks a verifiable changed-file reference, or the requested revision or plan passage cannot be resolved
- **THEN** available evidence stays readable and the UI identifies the missing detail without guessing a file or substituting a newer revision

#### Scenario: Open a task bookmark on a phone

- **WHEN** the developer opens an existing issue and tab URL or follows a retained report link
- **THEN** the requested work view or exact report opens in the dismissible canvas and dismissing it restores focus appropriately

### Requirement: Carry a selection from the canvas into the conversation

The canvas SHALL offer one recognizable Ask Abra action and a consistent, readable source label for diff lines, plan passages, and screenshot regions. Explicit attachment SHALL preserve typed text and return focus to the main composer. Inspecting other work SHALL preserve the original attachment until the developer replaces, removes, or sends it.

#### Scenario: Ask about A while inspecting B

- **WHEN** a developer selects lines on A, invokes Ask Abra, inspects B, reloads, and sends
- **THEN** the draft and sent message identify A's file, side and range, and the sent question reopens the captured excerpt even if A changes later

#### Scenario: Ask from a narrow viewer

- **WHEN** a keyboard user attaches a plan passage or a screenshot region from the narrow canvas
- **THEN** the composer receives focus with its existing question, and its attachment and the sent message use the same source label for the exact passage or region

### Requirement: Present a useful answer at each producing tool call

The conversation SHALL keep a concise takeaway at the native call's position. A small result SHALL be readable inline. A multi-item result SHALL surface significant findings and disclose partial coverage. A substantial generated comparison, board, or diagram SHALL offer one direct action from its inline preview to the complete layout.

#### Scenario: A blocking result occurs between two text segments

- **WHEN** a tool returns several findings including one blocker between two parts of Abra's answer
- **THEN** the transcript preserves that order, shows the blocker and its evidenced reason inline, and offers the remaining results without a stack of expanded cards
- **AND** a loaded subset is labeled as partial and replaying history preserves the original call identity

#### Scenario: A comparison is the tool result

- **WHEN** the tool call produces a multi-task comparison
- **THEN** one preview shows an evidenced takeaway or describes the available comparison, and one action opens the full layout directly without expanding an intermediate tool card

### Requirement: Open the exact generated layout from conversation history

The canvas SHALL resolve a retained surface by its owning conversation, surface identity, and layout revision, including layouts spanning tasks. It SHALL distinguish current bound data from captured values. Frozen reports SHALL reopen with their original contents. Opening a layout SHALL be read-only and preserve the user's place in chat.

#### Scenario: Reopen after a newer layout is published

- **WHEN** a developer opens the original comparison from chat, Back, or a bookmark after publication of a second revision
- **THEN** the original layout is displayed with its data mode identified, and a saved snapshot still shows its captured values
- **AND** a missing or foreign revision shows a local unavailable state without substituting the latest layout

### Requirement: Lead verification with attributable outcomes

Verification SHALL lead with the check outcome for the observed content, the independent review status, and the next available action. A reader SHALL be able to expand the underlying evidence, including provenance, commands, and fingerprints, and distinguish missing proof from an earlier pass.

#### Scenario: A change follows a passing check

- **WHEN** a check passed on an earlier revision and the current change has no matching receipt
- **THEN** the headline identifies the earlier pass and the absence of current proof, and the previous receipt remains inspectable

#### Scenario: Independent review is unavailable

- **WHEN** the checks match the observed content but the independent review cannot be read
- **THEN** both facts are visible together, available evidence remains readable, and any pending decision leads to its current bound form

### Requirement: Refresh visible canvas evidence together

The canvas SHALL offer one refresh action for its visible evidence. A failed section SHALL show a scoped retry and identify any retained last successful result. Refreshing SHALL preserve selection, drafts and unrelated observations, and heavy content SHALL load only when inspected.

#### Scenario: One of several evidence reads fails

- **WHEN** the reader refreshes a verification canvas and a single section fails
- **THEN** successful sections remain visible, the failed section offers Retry, and retrying reads only that section and its visible dependencies
- **AND** unopened screenshots, other tasks, and frozen report content are unaffected by live refresh

#### Scenario: Selection changes during refresh

- **WHEN** the developer opens B before a refresh for A returns
- **THEN** the late result cannot replace B's evidence or alter the draft

### Requirement: Find GitHub work through chat and the Work finder

The default Work overview and equivalent Abra inquiry SHALL expose the same GitHub inventory, filter semantics and coverage. Project, item kind, label, remote state and Abra role SHALL be optional filters. Existing local-only work and its detail navigation SHALL remain accessible.

#### Scenario: Ask what is open

- **WHEN** a user opens Work or asks Abra “What's open across my projects?”
- **THEN** both entry points include unassigned open issues and PRs across all registered GitHub projects and expose further pages when the visible answer is bounded
- **AND** inspecting an item leaves local intake, GitHub and the chat draft untouched

#### Scenario: Narrow or revisit the inventory

- **WHEN** a user filters for one project's labeled issues, requests merged PRs, or clears the filters
- **THEN** results include matches beyond the initial page, distinguish merged PRs from closed unmerged PRs and return to all open items when reset

### Requirement: Inspect remote state alongside Abra's work

An item SHALL show its project, number, kind, title, author when available, labels, GitHub state and Abra role. Detail SHALL give access to the source, body, recent discussion and linked local work or findings, with the observation time and any coverage limits.

#### Scenario: A review finishes while its PR is open

- **WHEN** the local review report is complete and GitHub still reports the PR open
- **THEN** the operator sees both outcomes, can open the private findings and can distinguish the author from the reviewer

#### Scenario: A fix ships while its source issue is open

- **WHEN** a local implementation task has a recorded merged delivery PR and its GitHub source issue is open
- **THEN** the issue, PR and local task expose their separate observed outcomes and links
- **AND** the operator can still find the issue in open results and the PR in merged results

#### Scenario: Select a colleague's PR for review

- **WHEN** the user selects the review action on an unassigned PR
- **THEN** the composer targets that exact PR and the assignment request is submitted only on Send

### Requirement: Load inventory details only on demand

The finder SHALL render available cached summaries while stale pages refresh, distinguish incomplete coverage from an empty result and suspend automatic inventory refresh when hidden. Selecting a row SHALL fetch details for that item alone.

#### Scenario: Return to a warm inbox

- **WHEN** a user reopens a fully loaded fresh finder, repeats the query in chat and opens one PR
- **THEN** both lists use the same cached summaries with zero inventory calls, and only the selected PR requires a detail read
- **AND** no changed-file reads run until review is requested

### Requirement: Each workspace subscriber owns its observation

Each live subscriber SHALL receive its own applicable baseline, ordered updates and terminal notification. This applies to repeated subscriptions to the same returned observation. Detaching a subscriber SHALL release its observation while preserving other subscribers, the native session and any existing admission.

#### Scenario: Two subscribers use one connection object

- **WHEN** a second subscriber attaches to the same observation after the first has seen the current epoch and sequence
- **THEN** the second receives its own full message and workspace state baseline before incremental updates
- **AND** detaching the first allows the second to continue observing the same native session

#### Scenario: A producer ends abnormally

- **WHEN** the producer of a live observation emits an invalid protocol event or exits unexpectedly
- **THEN** the affected subscriber receives exactly one bounded, sanitized error termination and releases its resources
- **AND** a later connection can establish a baseline without replaying the submitted prompt

#### Scenario: Two subscriptions observe the same admitted run

- **WHEN** subscribers observe one run with the same stable submission identity
- **THEN** each reports completion only from native evidence for that input and the native prompt is admitted at most once

### Requirement: Recommend the next actionable item on demand

Abra SHALL give one evidence-backed recommendation for a focus request and lead a catch-up request with the same choice given the same scope, evidence and stated priorities. It SHALL identify the decisive fact and source or explain why no supported action is available. Asking for or challenging advice SHALL leave assignments, approvals and tracked priorities intact.

#### Scenario: A decision can unblock other work

- **WHEN** the developer asks each question with the same priorities and a human decision is the only available action that unblocks the release
- **THEN** both answers lead with that decision and identify the dependency. The focus answer can end there. Catch-up also summarizes recent outcomes, work progressing independently and queued or gated work.

#### Scenario: Available evidence limits the choice

- **WHEN** a source is stale, unavailable or truncated
- **THEN** Abra states which part of the answer has limited coverage, preserves independently evidenced decisions and qualifies the recommendation. A claim that the developer has nothing to do requires sufficient coverage of the selected scope.

#### Scenario: A challenge changes the premise

- **WHEN** the developer moves a deadline in conversation or challenges the choice, then asks for focus or catch-up
- **THEN** Abra uses that premise in both answer styles, explains why its choice changes or holds, and keeps stored priorities until the developer requests a change.

#### Scenario: The developer includes wider GitHub work

- **WHEN** the developer requests “include open GitHub work” or explicitly selects a repository's GitHub inbox
- **THEN** either answer style considers the same expanded scope and identifies the relevant GitHub item. Ordinary briefings cover Abra-tracked work and its linked evidence. An unrelated open PR alone establishes no human obligation.

### Requirement: Resolve a requested action to the discussed GitHub item

When the developer explicitly requests pickup or private review after a recommendation, Abra SHALL use the existing assignment route for the intended repository and item, preserving existing retries and approvals.

#### Scenario: The recommendation identifies one PR

- **WHEN** the developer says “review that PR” after a recommendation clearly identifies a particular PR
- **THEN** Abra uses the original source identity and requested concern for a private review, and repeating the request resolves to the same assignment.

#### Scenario: Two items fit the reference

- **WHEN** a follow-up could reasonably refer to either of two PRs discussed
- **THEN** Abra asks which repository and PR the developer means before assigning any work.

### Requirement: Navigate the workspace at phone widths

At viewport widths up to and including 760 CSS pixels the workspace SHALL provide persistent, labeled Chat, Canvas and Settings navigation. An ordinary workspace visit SHALL open Chat. Users SHALL be able to identify the current destination and operate navigation by touch or keyboard. Only the active destination and its controls SHALL participate in reading and focus order.

#### Scenario: Start a conversation on a phone

- **WHEN** the user opens the workspace root in a 390-pixel-wide portrait browser
- **THEN** Chat is selected, the transcript and composer are visible, and connection status and pending decisions are reachable from Chat

#### Scenario: Open a bookmark or traverse history

- **WHEN** the user opens or reloads an existing evidence bookmark or Settings subpage, or uses Back or Forward between destinations
- **THEN** the active navigation item and visible content match the URL, including the evidence selection or Settings subpage it identifies

#### Scenario: Change width while inspecting evidence

- **WHEN** the user resizes from a phone width through the tablet layout to a wide desktop and back with evidence selected
- **THEN** the same selection appears in the appropriate phone destination, tablet sheet or desktop inspector, and the user can resume the same draft

### Requirement: Return from phone Canvas to a conversation in progress

Canvas SHALL open evidence links at their exact target and give access to the Work finder. Selecting Canvas directly SHALL reopen the last inspected target in the current tab and Abra session, or show the finder on first use. Switching destinations SHALL retain draft text, attachments, the transcript reading position and edits to a still-current native form. Navigation by itself SHALL have no submission effect.

#### Scenario: Choose work and revisit it

- **WHEN** the user opens Canvas before inspecting anything, chooses a task from the finder, opens a file in its diff, visits Chat, and taps Canvas again
- **THEN** the same task, diff and file reopen, with an action to find other work

#### Scenario: Follow evidence while writing

- **WHEN** the user starts a prompt, opens an evidence link from a message, and chooses Ask Abra on selected evidence
- **THEN** Canvas opens the linked target, then Chat restores the draft with the selected evidence attached and focuses the composer for explicit submission

#### Scenario: Read Settings while a reply arrives

- **WHEN** a user reading an earlier message visits Settings with a draft and edits to a current human decision, receives a reply, then returns to Chat
- **THEN** the earlier message remains in view, the draft and attached evidence are available, and reopening the same decision restores its edits

#### Scenario: Previously viewed evidence becomes unavailable

- **WHEN** the user revisits a Canvas target whose evidence is unavailable
- **THEN** Canvas identifies the unavailable selection and offers access to the finder and Chat

### Requirement: Compose within the visible phone viewport

Phone Chat SHALL keep the editable prompt and current submission action within the usable viewport as the software keyboard opens and closes. The transcript SHALL scroll independently, and wide message content SHALL stay within its own scrolling area. Existing submission and recovery behavior SHALL apply across destination changes.

#### Scenario: Type and send a prompt in portrait

- **WHEN** the user focuses the composer at a 375- or 390-pixel portrait width, opens the keyboard and types a multiline prompt
- **THEN** the edited line and applicable Send or Queue action remain reachable above keyboard and device insets, and the user can submit without panning the page sideways

#### Scenario: Resume after losing the submission response

- **WHEN** the user submits a prompt, loses the response, and returns to Chat after a connection interruption
- **THEN** Chat shows the original submission's confirmed or pending state through existing recovery and does not send a duplicate

### Requirement: Operate workspace Search by keyboard or touch

The web workspace and Settings SHALL expose a visible Search control and support ⌘K on macOS and Ctrl+K on Windows and Linux. Opening Search SHALL focus its labeled input. The user SHALL be able to move the highlight with arrow keys, select with Enter or a tap, and dismiss with Escape. Opening and dismissing Search SHALL preserve the active URL and workspace state.

#### Scenario: Look up work while writing

- **WHEN** a user with a draft and attached evidence opens Search from the composer, types a query, moves the highlight and presses Escape
- **THEN** the query stays as typed while highlighting, the composer regains focus, and the draft, attachment, transcript anchor and browser history are preserved.

#### Scenario: Search on a phone from Settings

- **WHEN** the user visits a Settings subpage directly on a phone and taps Search
- **THEN** the palette opens with reachable input and results, the workspace destinations are available without first loading a conversation, and dismissal restores the Search control on the same subpage.

#### Scenario: A modal already owns focus

- **WHEN** the user presses the palette shortcut inside another modal or repeats it while Search is open
- **THEN** the current modal retains input and a second palette does not open.

### Requirement: Find retained tasks from the palette

Search SHALL match local task titles and issue IDs across projects and across active and closed work. An exact ID SHALL rank first even when other matches exceed the preview limit. Task rows SHALL display title, project or unassigned status, and task status. Selecting a task SHALL open its overview. **See all results in Work** SHALL carry the search text into the full finder with the same project and status scope.

#### Scenario: Open an older task by ID

- **WHEN** a pasted ID exactly matches a closed task outside the initial finder page and also appears in many other titles
- **THEN** the exact task is first and selecting it opens that task in the inspector, including Canvas on a phone.

#### Scenario: Continue a title search

- **WHEN** a user types part of a title shared by tasks in several projects and selects **See all results in Work**
- **THEN** the finder opens on the first page with that query, all projects and all local work states selected, and the user can refine the results there.

#### Scenario: Results arrive late or cannot be read

- **WHEN** the query changes before an earlier read finishes, or the current read fails
- **THEN** a late response cannot replace the current matches, and a failed read is distinguishable from zero matches while matching navigation commands remain usable.

### Requirement: Navigate from the palette using workspace context

The palette SHALL offer Chat, Work finder and Settings navigation. For an inspected task it SHALL offer Plan, Diff, Verification and Reports, with the target task title. With an empty query it SHALL offer pending decision review when a human decision is waiting and resume the last inspected item when one is known in this tab and Abra session. Palette selections SHALL navigate without submitting a prompt or a decision.

#### Scenario: Inspect a diff and return to writing

- **WHEN** a user inspecting a task searches for “diff”, selects its named Diff command and later chooses **Return to chat**
- **THEN** the existing inspector opens the selected task’s Diff tab, and Chat restores the draft and attachments with focus in the composer.

#### Scenario: Resume an exact target

- **WHEN** a user opens Search in Chat after inspecting a specific file in a task’s diff
- **THEN** the empty palette offers to reopen that file, and choosing it restores the selection in Canvas or the desktop inspector.

#### Scenario: Review a pending decision

- **WHEN** a human decision is pending and the user chooses **Review pending decisions** from the empty palette
- **THEN** the existing Attention view opens with any edits to the current form preserved, and the answer awaits explicit submission there.

#### Scenario: Open Search without task context

- **WHEN** a user first opens Search with no selected task, saved inspection or pending decision
- **THEN** Chat, Work finder and Settings destinations are available and the palette omits the inapplicable contextual suggestions.

### Requirement: Browse independently scoped workspace destinations

The workspace SHALL provide distinct Chat, Work, GitHub, Thoughts, Attention and Settings destinations. Each collection SHALL own its filters, pagination, empty state and coverage.

#### Scenario: Triage unrelated collections on desktop

- **WHEN** the operator chooses Work from the desktop rail after viewing merged PRs for one repository
- **THEN** Work shows its own local tasks, Active/Closed/All, repository filter and local pagination. GitHub restores its own kind, remote state, role, label and scope on return. Personal Thoughts is available with zero repositories.

#### Scenario: Find information previously kept in the sidebar

- **WHEN** the operator visits Work, Attention or Settings
- **THEN** Work exposes Sessions, Capacity/fleet and device-local Recently inspected. Attention separates human-actionable native forms, permissions and obligations from other owners with coverage limits. Settings exposes Agents, Repositories with Onboard repository, Appearance and About/licenses.

### Requirement: Adapt navigation to the viewport and entry point

Chat SHALL remain the default visit. A task opened from Work SHALL occupy the primary reading area with an optional Abra conversation. Chat-originated evidence on wide desktop SHALL retain the live split. Tablet and phone views SHALL preserve the selected evidence, the draft and return navigation across viewport changes.

#### Scenario: Open a task or exact evidence on wide desktop

- **WHEN** the operator opens a ticket or one of its sections from Work above 1250 CSS pixels
- **THEN** the task opens full width within the workspace, and a summary gives its intent, latest known progress, next owner and available action
- **AND** Plan, Diff, Reports and Live session lead to their evidence. Search, Attention, prior bookmarks and browser history resolve their exact target. Earlier Verification and Activity links still reach the corresponding checks, findings, sessions or communications.

#### Scenario: Discuss a diff while it is visible

- **WHEN** the operator asks Abra about a selected diff from the task page or inspects the diff from Chat
- **THEN** the wide-screen reader and the existing Abra composer can be used together at the saved split width, preserving the draft, selection, transcript anchor and keyboard focus return
- **AND** returning to Work restores its list filters and position

#### Scenario: Move between tablet and phone

- **WHEN** a selected resource crosses the 1250 or 760 CSS pixel breakpoint with a draft open
- **THEN** the tablet reader or phone detail shows the same selection. On phones, Chat, Work, Thoughts and More remain reachable, GitHub and Settings are under More, and Search and Attention stay accessible. The input and primary action fit the visible keyboard viewport.

#### Scenario: Keep live chat beside every wide-screen task or evidence reader

- **WHEN** an operator above 1250 CSS pixels opens a task, Plan, Diff, Verification, Activity/session, report or generated evidence from Work, Search, Attention, a message, an existing bookmark or browser history
- **THEN** the central Abra transcript and usable composer appear beside the selected reader. Switching evidence sections, refreshing or following a related result preserves the same chat, draft, attachments and reading anchor. The return affordance restores the originating list or chat.

### Requirement: Share one chat and reader split

Every desktop chat-and-reader pair SHALL use one saved reader percentage per browser and app origin and one keyboard- and pointer-operable divider. The percentage applies to the space available to the two panes after navigation.

#### Scenario: Set the width once

- **WHEN** the operator drags the divider on Plan, opens Diff for another task, follows a session or report, and reloads the app
- **THEN** the same percentage is used throughout. An already open same-origin tab in another Abra session adopts the setting and a separate browser profile keeps its own. Arrow keys adjust the same value, and assistive technology can identify the handle and its current value.

#### Scenario: A temporary layout cannot fit the saved width

- **WHEN** the user crosses to a tablet sheet or phone detail, returns to desktop, changes the navigation width, or temporarily expands a report
- **THEN** both panes stay usable wherever the split is visible. A temporary fit or single-pane presentation leaves the saved preference intact for the next split.

### Requirement: Restore meaningful navigation and edits

Navigating SHALL preserve the session draft, attachments, transcript anchor, active native form edits and collection return state. Existing finder, Canvas, task, file, scope, surface and exact-revision URLs SHALL continue to resolve.

#### Scenario: Return to a list or interrupted conversation

- **WHEN** a user opens an item from a filtered later page, follows evidence, then uses Back or Forward
- **THEN** history restores the selected resource or original list query, page, scroll and focus. Chat restores the same draft and reading anchor even when a new reply arrived elsewhere.

#### Scenario: Reload an old link with no originating list

- **WHEN** the user opens a legacy finder, Canvas or exact-evidence bookmark in a fresh tab
- **THEN** finder resolves to Work, Canvas resumes a valid inspection for that tab and session or falls back to Work, and exact evidence keeps its original identity. Detail has a return path to its owning collection or Chat.

#### Scenario: A decision changes while the operator reads evidence

- **WHEN** a partially answered form is reopened after the controller has replaced its binding
- **THEN** the UI identifies the changed request and prevents edits or a submission for the older binding from applying to the replacement.

### Requirement: Carry the notebook source through the thought lifecycle

A verified saved, selected, discussed or accepted thought SHALL present a recognizable source card with an original Memos link when the source can be safely identified. The card SHALL distinguish captured wording from a live preview.

#### Scenario: Save, discuss and accept a private thought

- **WHEN** a save is verified, the operator attaches that memo to a draft, sends a question and later accepts an excerpt for work
- **THEN** the save receipt, draft, sent message and task identify the same notebook source. The user can open the original and inspect an on-demand preview with its available snippet, date and tags. The task displays the exact accepted excerpt.

#### Scenario: Memos changes or loses access

- **WHEN** a note is edited, removed, or the configured notebook account changes
- **THEN** accepted work still displays its retained excerpt. The preview explains the changed or unavailable source, a new discussion can reselect current wording, and credentials and private memo bodies stay out of global search history.

#### Scenario: Find work that used the memo

- **WHEN** a user opens Used in work for a verified personal note
- **THEN** a paged read lists only authorized tasks with an accepted reference to that notebook, account and memo, distinguishes accepted versions, and opens each exact task without changing the original note.

### Requirement: Search only committed presentation revisions

Workspace Search and transcript attachments SHALL use the surface or interactive review owner’s commitment evidence before exposing a revision. Discovery SHALL page bounded metadata in the authorized session, retain its continuation across filtered entries, and report incomplete coverage when commitment cannot be established from damaged records.

#### Scenario: The association exists before the revision commits

- **WHEN** publication stops after the producing-message association is stored but before the committed head advances
- **THEN** Search and the transcript omit the pending revision, the exact reader refuses it, and earlier committed revisions remain available.
- **WHEN** recovery completes publication
- **THEN** the matching revision becomes discoverable once and opens in its exact reader.

- **AND** for legacy pending review heads that lack verified predecessor metadata, Search omits the predecessor and reports incomplete coverage until recovery verifies it.

#### Scenario: A publication page has no visible matches

- **WHEN** a page contains pending or malformed associations and another page exists
- **THEN** the caller receives the continuation and can reach committed matches on later pages without loading complete publication bodies during search.

### Requirement: Preserve the reason a publication matched

The workspace palette SHALL retain owner-confirmed matches for the active query when combining them with local previews. A producing tool call or message ID SHALL lead to the exact authorized publication revision even when the displayed label omits that identifier. Duplicate hits for the same target SHALL yield one selectable row.

#### Scenario: A tool call ID matches only association metadata

- **WHEN** the operator enters the producing call ID and the committed surface or review has a different title and target ID
- **THEN** the palette shows that revision and selecting it opens the matching reader.

#### Scenario: Local and remote hits name the same current revision

- **WHEN** a local preview and a result confirmed by producing message ID refer to the same session, kind, target and revision
- **THEN** the palette retains the match once, and a matching earlier revision remains separately selectable.
- **AND** results confirmed for a previous query or session cannot appear as confirmed hits for the current one.

### Requirement: Enumerate owned planning documents once per discovery request

For each issue inspected during a plan passage search, the system SHALL enumerate the eligible worktree documents or delivered archive tree at most once per request. It SHALL preserve per-document containment, bounds, passage identity, coverage and continuation. A subsequent selection SHALL validate the current source again.

#### Scenario: Search multiple documents from one archive

- **WHEN** a discovery page inspects three Markdown files in one delivered archive
- **THEN** it resolves the retained commit and lists its tree once, reads eligible content from those blobs under existing size limits, and returns the same ordered passage identities and cursor as individual reads.

#### Scenario: A worktree document changes after discovery

- **WHEN** an active document disappears or its path resolves outside the owned change while the discovered files are being read
- **THEN** the search preserves valid neighboring results and reports limited coverage for the unavailable document.
- **WHEN** the user later opens a passage whose content or generation changed
- **THEN** the reader rejects the stale selection rather than using the earlier observation as authority.

### Requirement: Resume work from a current briefing

A requested briefing SHALL use a bounded current snapshot and identify human decisions, recent finished outcomes, ongoing assignments and queued work with their blockers. It SHALL preserve the distinction between a proposed next action and a required human decision. Material items SHALL have identifiable sources and usable targets where available. Asking for or opening a briefing SHALL leave work and outstanding decisions intact.

#### Scenario: Return on a fresh browser

- **WHEN** one tracked PR has a current human merge checkpoint, a never-inspected investigation has finished and a third task awaits CI
- **THEN** chat identifies the single human action, opens the corresponding evidence and current form, links the saved research findings, and describes the CI wait as work Abra is watching. A blocked dependent identifies what must clear.

#### Scenario: Reopen the same situation

- **WHEN** the developer requests another briefing and the same human decision is still outstanding
- **THEN** the decision remains visible regardless of its age or prior inspection. The recent outcomes can repeat. The briefing describes them as recent outcomes without asserting they appeared since the developer last looked.

#### Scenario: Follow a stale or settled decision

- **WHEN** another device settles a question or a PR head changes before the developer opens or submits the decision
- **THEN** the existing native checkpoint route revalidates the binding. The app explains the changed state and offers the next current decision when one exists. Opening a briefing or clicking its evidence never approves or advances work.

#### Scenario: The covered fleet is quiet

- **WHEN** observation covers the selected scope, there are no human actions and only an ordinary CI wait remains
- **THEN** Abra says that nothing needs the developer and identifies the wait in a short answer.

### Requirement: Reopen recently inspected tasks from Work

Work and workspace search SHALL retain Recently inspected as a device-local navigation list of explicitly visited tasks. With existing or fresh browser storage, the list SHALL serve only as a shortcut for reopening work. Chat SHALL be the single user-facing focus and briefing experience.

#### Scenario: Reopen a task after upgrade

- **WHEN** existing local inspection history identifies a still-accessible task with no new result
- **THEN** Recently inspected lets the developer reopen that task from its existing destination. The standalone change comparison and a parallel briefing panel are absent.

#### Scenario: No local history

- **WHEN** the browser has no local visits or cannot read its storage
- **THEN** Recently inspected explains its empty or unavailable state. Chat can still brief the developer and Attention can still show current obligations.

### Requirement: Focused decision review

The workspace SHALL present consequential Explore choices as a single revision-bound batch and present the current plan brief with its material changes.

#### Scenario: Review a batch

- **WHEN** Explore raises independent consequential choices
- **THEN** the person can review the recommendation for each, accept them together or edit answers before submitting one native form

#### Scenario: Deliver a decision in Chat

- **WHEN** a new decision reaches idle desktop Chat
- **THEN** its bound editor opens beside the conversation once for that revision

#### Scenario: Preserve focus

- **WHEN** a decision arrives while the person is typing, inspecting evidence or using a phone
- **THEN** Chat offers direct access while preserving the current view and draft

#### Scenario: Review a first plan

- **WHEN** a person reviews a new full OpenSpec plan
- **THEN** its brief presents outcomes, the recommendation, risks and evaluated alternatives with their tradeoffs, with supporting documents available on demand

#### Scenario: Review a revised plan

- **WHEN** a revised plan is presented
- **THEN** the canvas leads with the changes and their significance, or identifies unavailable comparison evidence, and offers the full current brief

#### Scenario: Read the outcome

- **WHEN** a person opens Reports for completed work
- **THEN** the report summarizes delivery, verification, limitations and the next action, with detailed evidence available on demand

### Requirement: Inspect proposal findings for the reviewed revision

The workspace SHALL present selected proposal reviews in an A2UI findings view linked to the exact reviewed plan. It SHALL distinguish the reader's interpretation, actionable findings, cited evidence and outstanding decisions. A person SHALL be able to distinguish a completed clean review, an outstanding review and an explicit human choice to continue without one.

#### Scenario: Read the report and act on one scope question

- **WHEN** a fresh review raises a scope question and a wording edit
- **THEN** the findings view shows the reason and evidence for each and opens the current scope question in the existing decision flow
- **AND** reading findings, opening evidence or submitting editorial feedback does not answer that question or approve implementation

#### Scenario: Reopen an earlier dashboard

- **WHEN** plan B replaces plan A and the person reopens A's published dashboard after restart
- **THEN** the view identifies A, shows A's retained reading and findings, and identifies them as historical
- **AND** the person can reach B's current review status without submitting a decision for either revision

#### Scenario: Review has no findings or is unavailable

- **WHEN** a completed report has no material findings
- **THEN** the view shows the reader's understanding and the completed outcome
- **WHEN** review is unavailable instead
- **THEN** the person sees the reason and can reach the authorized retry or continue choice, including when ordinary plan approval is optional

#### Scenario: Reopen after explicit continuation

- **WHEN** the person reopens the reviewed work after choosing to continue with the reviewer unavailable
- **THEN** the view identifies that choice and revision and distinguishes it from a successful independent review

### Requirement: The task diff covers the writer checkout since the issue base

For an active assignment, Work SHALL show a bounded comparison of the actor's current checkout against the recorded issue base and label a successful read “Live sandbox”. The comparison SHALL include changes across all sessions. Explicitly selecting a session SHALL show that session's native diff. Limits on entries or patch content SHALL be visible.

#### Scenario: The server starts before the repository is imported

- **WHEN** Apply creates an untracked file, stages an edit, edits a tracked file via the shell, then commits some changes and continues editing
- **THEN** successive task diffs show the paths, statuses and patch contents against the original base, including committed and subsequent working changes
- **AND** a clean checkout produces a successful empty comparison even after the actor starts its server before importing the issue source.

#### Scenario: The user selects a single session

- **WHEN** Explore and Apply both changed files and the user switches from the task diff to a session diff
- **THEN** the selected session is identified and its OpenCode diff is displayed, and returning to the task diff restores the comparison against the issue base.

### Requirement: Paused and historical diffs identify their source

Before suspension Abra SHALL attempt to retain a bounded, timestamped comparison from the active writer. While paused or disconnected it SHALL show the most recent valid snapshot as “Last observed” with the observation time, or an explicit unavailable state if none exists. A failed read SHALL never replace a valid snapshot with an empty diff. Submitted and delivered diffs SHALL identify the immutable candidate and actual delivered revision respectively.

#### Scenario: The writer becomes unavailable

- **WHEN** the actor disconnects while Apply has uncommitted work or a pause races with the final diff read
- **THEN** Work identifies the last successful observation and its age, or reports unavailability and the recovery action if there is no observation
- **AND** inspecting the paused issue makes no request that can resume the actor.

#### Scenario: The user opens a historical submission or delivery

- **WHEN** the user inspects a submitted candidate or delivered PR after the writer is suspended or retired
- **THEN** Work reads the retained Git content at the corresponding SHA and displays that revision without contacting any actor
- **AND** delivery records expose the actual PR URL and head SHA.

### Requirement: Preserve endpoint-specific live observation evidence

Live observations SHALL preserve each native endpoint's activity and authorization context. Any adopted reuse SHALL be limited to demonstrably equivalent reads within that observation and MUST NOT cross actors or teams, hide fresh state in later requests or provide cached authorization to mutations. Combined retained and native evidence SHALL preserve their independent consistency limits. Endpoint-specific independent reads remain the selected implementation where no equivalent inventory exists.

#### Scenario: Aggregate supervision reads several actors

- **WHEN** one aggregate observation reads sessions served by distinct native actors
- **THEN** each actor supplies its own activity evidence and another actor's inventory cannot be substituted merely because the method name matches

#### Scenario: Later request follows a native state change

- **WHEN** activity changes after an observation completes
- **THEN** a subsequent observation obtains fresh activity rather than a result retained by the earlier request

#### Scenario: Two teams observe concurrently

- **WHEN** separate authorized teams use an observation service simultaneously
- **THEN** no shared read returns another team's session data or client authority

### Requirement: Browser observation has one disposable lifetime

A mounted browser observation SHALL own its connection attempts, repair reads, retry delays, invalidation batching and visibility subscription. Disposal SHALL stop that owned activity and prohibit late publication without stopping native work, replaying input or discarding retained drafts. Hidden-page suspension, bounded reconnect and baseline ordering SHALL retain their existing semantics.

#### Scenario: Disposal occurs during baseline repair

- **WHEN** the workspace observation is disposed while a baseline request or backoff is active
- **THEN** its requests and retries end, no later result changes the disposed view and no native Stop or input admission occurs

#### Scenario: Page is hidden during reconnect

- **WHEN** an observation becomes hidden while a retry is scheduled and later becomes visible
- **THEN** retry behavior follows the existing visibility rules and establishes one eligible connection rather than duplicate reconnect loops

#### Scenario: A stale epoch arrives during repair

- **WHEN** an old subscription emits after a newer valid baseline has been established
- **THEN** it cannot replace the newer state and any required repair remains bounded

### Requirement: Shared producers retain independent observer lifetimes

Observers sharing a producer SHALL each receive their own valid baseline and applicable ordered updates. Releasing one subscription SHALL release its local work without terminating another subscriber or the underlying native execution. Producer failure SHALL yield one bounded terminal or reconnect outcome per live subscriber.

#### Scenario: One subscriber detaches

- **WHEN** two subscriptions share a feed and one detaches
- **THEN** the other continues receiving updates and the detached subscription retains no active listener or retry

#### Scenario: Producer fails with both subscribers live

- **WHEN** a shared producer fails unexpectedly
- **THEN** each live subscription receives its own bounded failure or reconnect outcome without hanging indefinitely or submitting work

### Requirement: Attribute decision evidence to the revision under approval

For plan and merge approvals, the shared decision reader SHALL identify the bound target, its recorded predecessor when available, the consequence of answering, and the applicability of the evidence it cites. A comparison SHALL identify both revisions and distinguish a recorded description from an independently verified result. An unknown comparison or evidence match MUST be explicit.

#### Scenario: A plan changes after feedback

- **WHEN** a revised plan replaces an immediate rollout with a canary and its brief records both the change and its significance
- **THEN** the reader identifies the two plan fingerprints, shows the recorded change and significance, and gives access to the current plan beside the bound answer. Any independent proposal review is labeled with the revision and status it covers.

#### Scenario: A replacement merge candidate has an earlier pass

- **WHEN** the current merge decision targets B, the recorded predecessor is A, and the only verification and Review receipts cover A
- **THEN** the reader identifies B as the target and A as its predecessor, makes the A-to-B change evidence accessible when retained, labels both receipts as earlier, and states that coverage for B is unconfirmed. A later receipt for B updates only the evidence it proves.

#### Scenario: Comparison evidence is missing or incomplete

- **WHEN** the operator sees an initial approval, a revised target whose predecessor is unavailable, or a known pair whose change details cannot be read
- **THEN** the reader distinguishes a first target from an unavailable predecessor when the record supports that distinction. For a known pair it identifies both revisions and explains the missing detail. No case presents an inferred change or an unproved match as fact.

#### Scenario: Two plan revisions have identical captured excerpts

- **WHEN** plan fingerprints differ and the retained excerpts and change description establish no specific difference
- **THEN** the reader reports the identity change and the limit of the available comparison. It does not claim the proposals are equivalent.

#### Scenario: The target changes while the evidence is open

- **WHEN** B replaces A while the operator is reading A, including after reconnect
- **THEN** a view of A remains identifiable as historical or offers the current decision. A's comparison and receipts cannot be presented as current evidence for B. Inspection leaves the pending decision and the operator's draft intact, and only the current native form can submit an answer for B.

### Requirement: Reach one human decision from each workspace entry point

Chat, the human Inbox and Work SHALL present consistent ownership, next action, and a common destination for a given task decision. That destination SHALL show the target and consequence with the relevant plan, change, or delivery evidence and its current bound editor. The Inbox SHALL count each outstanding human action once. Machine waits and work awaiting Abra SHALL be distinguishable from actions for the human.

#### Scenario: An approval appears in three places

- **WHEN** a merge decision is announced in Chat and is also discoverable in Inbox and Work
- **THEN** each route opens the same reviewed revision and current approval, the Inbox counts it once, and reading any route leaves the decision pending. Requesting a revision and approving are explicit, distinct actions.

#### Scenario: A decision changes while someone is reading

- **WHEN** a second tab resolves a decision or a new candidate supersedes the revision behind a bookmarked link
- **THEN** all entry points reflect the current state on observation, the obsolete action cannot authorize the new candidate, and the reader can reach the current decision or see it is settled.

#### Scenario: An interrupted response is resumed from a different entry point

- **WHEN** a plan or merge response including any revision feedback has been reserved and its submission or acknowledgement is interrupted
- **THEN** the operator can recover the exact pending answer after reload or observe its existing outcome. If another native surface supplied the opposite answer, the controller holds the dependent phase and the reader explains how to obtain a fresh explicit decision. Neither outcome may silently override the other. Existing native-only approvals with no contrary reservation remain valid under their original bindings.

#### Scenario: Other work and generic permissions remain accessible

- **WHEN** the workspace has a generic native permission, a lead proposal awaiting Abra, and a routine CI wait
- **THEN** the permission remains directly answerable with its resource and choices, and the other items retain their true owner. Existing Attention and task bookmarks, selected evidence and an unsent Chat draft survive navigation to the new presentation. GitHub inventory and private Thoughts remain reachable through their existing access boundaries.

### Requirement: Explain an explicit return using retained evidence

For a completed supported absence, Abra SHALL offer one briefing for that interval. It SHALL identify evidenced completions within the interval, outstanding human decisions across the selected work regardless of age, and current ongoing or queued work. The leading recommendation SHALL give its deciding fact and link to the current decision or result when available. Ordinary focus and catch-up retain their current-snapshot semantics.

#### Scenario: Return after work has changed

- **WHEN** one investigation closed during the absence, an older scope question still blocks a dependent, and a third task is waiting for CI
- **THEN** the briefing links the research report, identifies the current scope question and its dependent, and labels CI as an ongoing wait. It identifies any outcomes after the return boundary as outside the interval.

#### Scenario: Outcome history is incomplete or longer than the display

- **WHEN** a closed task lacks a reliable completion time or more in-interval completions exist than fit in a briefing
- **THEN** only known in-interval completions contribute to its interval count. Coverage limits and omitted entries are explicit. A sampled snapshot time or a generic last update is insufficient to date a completion. Delivery and closure are described according to their respective evidence.

#### Scenario: Read the briefing again

- **WHEN** the operator reopens a completed interval after a decision has changed
- **THEN** the interval boundaries remain the same and decisions are rechecked against current evidence. Opening it does not mark outcomes seen, resolve incidents, duplicate prompts, advance work, or grant authorization.

### Requirement: Browse and discuss Ideas inside AbraCode

The workspace SHALL expose Ideas on desktop and phone, through navigation and the command palette. Browsing, filtering by text, tag or date, paging and opening local detail SHALL require zero model calls. Discussing a selection SHALL attach its versioned reference to the editable chat draft and require explicit submission.

#### Scenario: Browse on a phone with zero repositories

- **WHEN** the operator opens Ideas, filters by a tag, opens an idea from a later page and goes back
- **THEN** the view shows the local original and returns to the filtered results without starting a conversation or creating work
- **AND** a storage error gives a retryable failure distinct from an empty collection

#### Scenario: Two ideas have similar snippets

- **WHEN** the operator chooses the second idea from the palette and attaches it to an existing question
- **THEN** the draft retains its text and identifies the chosen local idea, and sending resolves that exact selection or reports that it is unavailable

### Requirement: Distinguish accepted wording from a live source

Source cards SHALL display the issue’s accepted wording and open its local idea in the current workspace.

#### Scenario: Inspect work linked to a local idea

- **WHEN** the operator opens Used in work for a local idea that was accepted for a task
- **THEN** they can open the exact authorized issue and see its captured wording independently of any live preview

### Requirement: Recover a stale Inbox link using the current operator Inbox

The operator Inbox SHALL use the same set of actionable forms as the workspace search and Inbox count. A fallback from an obsolete form link SHALL open a current form at its normal destination, including when the remaining form has no task checkpoint. Stale forms may provide context and SHALL be excluded from actionable forms.

#### Scenario: The remaining decision is a standalone form

- **WHEN** an operator follows a stale Inbox link and the only actionable form is an active standalone form
- **THEN** the panel offers that form and its link opens the same bound editor as workspace search
- **AND** the stale form contributes no pending action to the badge.

#### Scenario: A bound task decision coexists with a permission

- **WHEN** a task has both a retained obligation and its active bound form and an independent permission is pending
- **THEN** the Inbox counts the task decision once and counts the permission separately
- **AND** the task form opens the bound task editor, the permission opens its own editor, and other owners' obligations remain visible as context.

#### Scenario: Contradictory checkpoint data

- **WHEN** a settled approval receipt contradicts the recorded operator response
- **THEN** the controller rejects that receipt during decoding.

### Requirement: Preserve the two paging positions in Ideas

The Ideas view SHALL offer accessible previous and next actions for filtered search and linked work. Each view SHALL navigate according to its own continuation and expose only available actions for navigation.

#### Scenario: Return to a filtered idea page

- **WHEN** the operator filters Ideas, advances to a later page, opens an idea and returns to the list
- **THEN** the same filters and cursor page are restored and Previous returns to the preceding results.

#### Scenario: Browse linked work within an idea

- **WHEN** an idea has more accepted issues than fit on one page and the operator advances then returns
- **THEN** each action shows the corresponding page of linked work for that idea and preserves the surrounding Ideas search.

### Requirement: Count actions owed by the human consistently

The navigation, Attention and task header SHALL derive actionable human decisions from the same owner, target and availability evidence. A decision SHALL be counted once across its representations. A person SHALL reach the corresponding question and evidence directly. Other owners' obligations, unavailable forms and partial coverage SHALL remain distinguishable.

#### Scenario: Human and agent both owe a reply

- **WHEN** one plan has a usable human form, a worker owes an acknowledgement, and another required form is undelivered
- **THEN** the human count is one, Review next opens that plan, and the two other items show their owners and status outside the human count
- **AND** opening either representation of the plan resumes one draft for its binding without duplicate editable controls

#### Scenario: A blocking question falls outside the first history page

- **WHEN** a current question follows a page of resolved requests
- **THEN** following its attention or activity link opens that exact request with its owner, response state and linked answer when present

### Requirement: Read the accepted plan as it progresses

Plan SHALL show accepted intent, criteria, consequential choices and approval state. Full-spec plans SHALL expose ordered tracked steps with labels, observed completion and links to owned source locations. Lightweight and research plans SHALL show their short contracts. Missing, stale or partial evidence SHALL be identified.

#### Scenario: Return to running or retired work

- **WHEN** a user opens a running full-spec plan after a step completes, or reopens its retained revision after retirement
- **THEN** the running view reflects the changed row and the retired view uses the attributable final plan and revision
- **AND** an untracked active step is never inferred from the first unchecked row. A missing historical plan is explicitly unavailable.

### Requirement: Read an evidence-backed outcome at review and after delivery

Reports SHALL present the accepted outcome, observed results against available criteria, the relevant diff revision, checks, independent Review, unresolved findings and limitations. The report SHALL link to available sources and distinguish approval, delivery, cleanup and closure. Research SHALL use its retained investigation report. Existing immutable reports and exports SHALL stay addressable.

#### Scenario: Reconsider a revised merge

- **WHEN** a revised head awaits approval and the prior reviewed revision is known
- **THEN** the decision links what changed since that revision and identifies current checks and Review separately from earlier evidence
- **AND** if comparison or criterion-level proof is unavailable, the report marks the gap without presenting it as passed

#### Scenario: Reopen a completed task

- **WHEN** the worktree has been retired or a branch was preserved without merging
- **THEN** the report shows what the retained receipts establish, including delivery mode, limitations and remaining actions, without requiring a new worker turn

### Requirement: Observe the selected worker at session scope

Live session SHALL default to the exact current assignment and honor explicit historical session selections. Known text or tool-stream updates SHALL refresh only that session's mounted live content. Planning, verification, scheduling and unknown changes SHALL retain appropriate live invalidation, reconnect and manual-refresh behavior.

#### Scenario: Stream a repair with an earlier worker of the same role

- **WHEN** Apply attempt two streams while the first attempt remains in history
- **THEN** Live session defaults to attempt two, a link to attempt one remains on attempt one, and token-only updates cause zero finder, plan or diff reads
- **AND** a real task-checkbox change still updates the mounted plan. If the new assignment lacks a session, the reader reports that state.

### Requirement: Render feedback as a human-readable receipt

A review response SHALL appear as the person's choices or comment with its source revision, admission state and any linked follow-up. Central Abra SHALL be able to retrieve the exact retained response. Rendering SHALL verify the admitted response identity and preserve ordinary user-authored messages.

#### Scenario: A short visual choice survives reload

- **WHEN** an operator submits a choice, loses the response and reopens the conversation
- **THEN** the admitted message has one correlated feedback receipt showing what the person chose, and the resulting revision appears when published
- **AND** native transport instructions and serialized protocol fields stay out of the human receipt. Similar text typed manually remains an ordinary message.

### Requirement: Stream live conversation and activity references natively

The workspace SHALL stream assistant text and tool-call output incrementally through the native conversation message stream without waiting for polling or turn completion, and SHALL exclude duplicated transcript arrays from workspace metadata state. Generated views, interactive reviews and saved artifacts SHALL attach to messages as lightweight activity references whose full payloads remain lazily fetched and ownership-verified.

#### Scenario: Assistant streams text and tool input

- **WHEN** the central agent emits incremental text or tool-input deltas during an active turn
- **THEN** the workspace renders the incremental output live without waiting for turn completion or a periodic fallback read

#### Scenario: Surface or review attaches to a conversation turn

- **WHEN** a turn produces a generated view, interactive review or saved report
- **THEN** the stream delivers a lightweight activity reference bound to the producing message and revision, and opening it fetches the verified payload lazily

### Requirement: Render generated views with one v1.0 catalog in place

Generated views SHALL use one canonical A2UI v1.0 catalog derived from the upstream basic catalog, rejecting historical v1–v4 catalog identifiers and custom prefixed wire keys. Updating an existing surface revision SHALL apply component and data updates in place without discarding client control state, and live work updates SHALL refresh bound widgets without re-rendering unrelated surface content.

#### Scenario: Surface revision updates an active view

- **WHEN** a new revision is published for an already mounted surface identifier
- **THEN** the view updates in place and preserves unrelated local input and disclosure state

#### Scenario: Historical v1–v4 catalog identifier is supplied

- **WHEN** a surface publication references a retired v1–v4 catalog identifier or custom prefixed wire key
- **THEN** validation rejects the unsupported catalog instead of normalizing it through a legacy adapter

### Requirement: Render view text and external media safely

Generated view Markdown SHALL render CommonMark without corrupting underscored code identifiers or injecting raw HTML. Media components and link-opening actions SHALL reject relative URLs, credentials and disallowed schemes before issuing requests or opening windows.

#### Scenario: Markdown contains code identifiers

- **WHEN** generated view text contains underscored identifiers such as `abra_render_ui` or `issue_id`
- **THEN** the rendered text preserves the literal underscores without converting segments into emphasis

#### Scenario: Generated view supplies a relative media or link URL

- **WHEN** a generated view supplies a relative path or non-HTTP(S) URL for media or link opening
- **THEN** the renderer rejects the relative or disallowed URL before issuing a request or opening a window

### Requirement: Render interactive reviews with native v1.0 controls

Interactive reviews SHALL compose standard A2UI v1.0 input and validation controls for single-select, multi-select and text comments alongside design-preview choice groups, using two-way data-model bindings and the active workspace theme tokens. Review reads and submissions SHALL validate only current revisioned review records without scanning unrelated reviews under a write lock.

#### Scenario: Operator completes a review with validation checks

- **WHEN** an operator edits answers in an interactive review and submits
- **THEN** native v1.0 data bindings and validation checks reflect answer state, inherit the active theme and submit without scanning unrelated review records under the review write lock

### Requirement: Apply ordered live updates against a valid baseline

Live workspace updates SHALL identify their observation epoch, order and relevant source revisions, rejecting observations that omit required ordering metadata. A client SHALL apply an incremental update only to its matching baseline. Duplicate, out-of-order, foreign-session or gapped updates MUST NOT replace newer valid data, and high-frequency text or tool deltas MUST NOT evict state snapshots from observation delivery.

#### Scenario: Incremental update follows bootstrap

- **WHEN** a valid update follows the established baseline in the same session and epoch
- **THEN** changed state is applied while native message and tool identities, visible ordering and unchanged evidence are preserved

#### Scenario: Delta arrives with a gap

- **WHEN** an incremental update has no matching baseline or skips a required sequence
- **THEN** it is not applied and the observer obtains a full baseline while labeling the retained observation appropriately

#### Scenario: Older connection emits after restart

- **WHEN** an old connection sends an update after a new observer epoch has been established
- **THEN** it cannot supersede that new epoch's state even if its timestamp appears newer

#### Scenario: Streaming token burst overlaps a state snapshot

- **WHEN** rapid text or tool deltas arrive alongside a workspace state update
- **THEN** the state snapshot is delivered intact without triggering a spurious sequence gap or forced bootstrap reload
