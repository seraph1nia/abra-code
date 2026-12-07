# typed-contracts Specification

## Purpose

Ensure external inputs and retained orchestration evidence are validated before they can influence execution, authorization, delivery or recovery.

## Requirements

### Requirement: Validate external data before use

The system SHALL validate the structure and safety-relevant values of CLI JSON, repository manifests, parsed configuration, plugin-owned wire responses and tool arguments before using them. Missing fields, invalid values and malformed JSON MUST produce a source-specific diagnostic without optimistic defaults or lifecycle advancement. Fetched Git object IDs, retained report payloads and JSON inbox rows SHALL produce bounded typed read failures on malformed input. Additive upstream fields SHALL remain compatible when the consumed contract remains valid.

#### Scenario: OpenSpec returns a syntactically valid invalid result

- **WHEN** an OpenSpec status response contains invalid artifact or completion fields
- **THEN** the system reports the command and invalid field path and retains the execution and its evidence without advancing it

#### Scenario: Forge response grows an unrelated field

- **WHEN** a forge response includes a new field while all consumed identity and readiness fields remain valid
- **THEN** the response remains usable and existing readiness checks still apply

#### Scenario: Invalid model-facing arguments

- **WHEN** a tool request contains an unknown policy or an invalid identifier
- **THEN** validation rejects it before issue creation, resource allocation or record mutation

#### Scenario: Git returns malformed commit text

- **WHEN** the fetch operation resolves a ref and Git returns text that fails the supported commit ID grammar
- **THEN** the caller receives a source-specific invalid-data failure before using the value as a base commit

#### Scenario: A retained report is corrupt

- **WHEN** a reader or recovery operation encounters malformed JSON in an export receipt or the required embedded report data
- **THEN** the operation returns a bounded data or report-integrity failure and preserves the existing artifact

### Requirement: Distinguish expected waits from failures

Operation results SHALL distinguish completed work, routine waiting, retryable external failure, failed verification and unsafe recovery conditions. Retry policy MUST derive from this classification and retained identity, rather than free-text message matching or retrying every failure.

#### Scenario: Waiting is not a failed execution

- **WHEN** CI is pending or required review approval has not arrived
- **THEN** the execution records a waiting reason and next observation time and retains its current delivery authorization

#### Scenario: Changed remote identity

- **WHEN** the PR head or owned repository identity differs from recorded delivery evidence
- **THEN** the system stops the affected mutation and surfaces recovery or renewed verification requirements without automatic merge

### Requirement: Keep representations consistent

Validated data contracts SHALL define the accepted tool and observer representations as well as their internal types. Successful custom tools SHALL return structured output conforming to their advertised output contract and consistent with their human-readable success content. Diagnostic output MUST identify the operation and offending field without dumping credentials or unlimited external payloads. Already validated native runtime values SHALL retain their native identities and timestamp semantics. Existing omission-versus-null behavior and additive durable evidence MUST be preserved when codecs or native schema projections change.

#### Scenario: Input description matches execution validation

- **WHEN** a tool advertises accepted workflow and policy fields
- **THEN** the handler accepts exactly that documented validated shape and returns a consistent structured failure for invalid data

#### Scenario: Native diagnostic timestamps cross the observer

- **WHEN** a decoded native message is projected to a custom wire response
- **THEN** it is encoded to the documented JSON timestamp representation and the observer receives a validated response

#### Scenario: Successful tool exposes machine-readable data

- **WHEN** a custom tool completes successfully
- **THEN** its native structured output conforms to the advertised output schema and agrees with its success content, including valid no-value results

#### Scenario: Unknown tool argument is rejected

- **WHEN** a caller supplies an undeclared argument to a custom tool whose contract rejects excess properties
- **THEN** the request is rejected before its handler mutates state and the field is not silently stripped to permit the action

#### Scenario: Optional output field is absent

- **WHEN** an optional observer or retained-record field has no value
- **THEN** encoding preserves its existing omission behavior rather than introducing a null value or an explicit undefined wire field

#### Scenario: Native error is projected to diagnostics

- **WHEN** a native model or error value is used in a diagnostic response
- **THEN** the projection retains the native identity and consumed field semantics, applies intentional local refinements and excludes raw provider response bodies

### Requirement: Native failures preserve their classification

Rejected custom tool actions and expected tool-policy rejections SHALL use the native recoverable tool-failure channel with a bounded safe reason, stable domain code and applicable recovery guidance. They MUST NOT be represented as successful tool content or unexpected defects. Explicit routine waits SHALL remain successful classified domain values. Unexpected implementation defects and cancellation MUST retain their distinct semantics rather than being converted into ordinary validation failures.

#### Scenario: Worker attempts a forbidden tool

- **WHEN** an Explore worker attempts a shell tool that its role prohibits
- **THEN** the native call fails through the expected tool-error channel, remains rejected and does not authorize any lifecycle transition

#### Scenario: Controller rejects a stale action

- **WHEN** a custom tool action is rejected because its generation or checkpoint evidence is stale
- **THEN** the host observes a failed tool call with the safe code and recovery guidance rather than a successful result containing an error envelope

#### Scenario: Delivery is waiting normally

- **WHEN** an authorized delivery observation reports pending CI or review
- **THEN** the tool returns the classified wait as successful data without presenting the wait as a failed tool execution

#### Scenario: Implementation defect occurs

- **WHEN** an unexpected programmer defect occurs during tool execution
- **THEN** it remains distinguishable from an expected domain rejection and does not generate a fabricated successful or retry-authorizing response

### Requirement: Observer errors have a declared domain contract

Expected observer and web-gateway failures SHALL have schema-defined error identities, safe user-facing messages and accurate HTTP status codes (`400` for invalid input, `404` for missing resources, `409` for stale/conflicting state, `503` for unavailable services) so clients can distinguish a missing issue, stale form or conflict from connection failure. Inbox reads SHALL preserve domain codes for invalid selections and unavailable resources. Tagged native host errors SHALL map to declared domain errors rather than crashing as unexpected defects. Such errors MUST NOT mutate lifecycle state or hide unrelated readable work.

#### Scenario: Planning document is unavailable

- **WHEN** a planning-document read targets a retired worktree or an unavailable owned document
- **THEN** the observer returns its declared unavailable-resource error and the client can preserve the ticket and other readable views

#### Scenario: Native host returns a tagged not-found or unavailable error

- **WHEN** an in-process or client native call returns a tagged session-not-found or service-unavailable error
- **THEN** the boundary maps it to a declared domain error rather than terminating as an unhandled defect

#### Scenario: Web submission hits a stale form or conflict

- **WHEN** a browser request targets a changed form, invalid cursor or conflicting submission identity
- **THEN** the HTTP gateway returns the matching status code and safe actionable explanation instead of a generic conflict message

#### Scenario: Observer connection fails

- **WHEN** a read cannot reach the native service
- **THEN** the client identifies connection failure separately from a declared missing-resource error and keeps its last snapshot marked stale

#### Scenario: An inbox detail cannot be observed

- **WHEN** a user selects an inapplicable project, the remote has imposed a cooldown, or a client calls the inbox from outside its central location
- **THEN** an inapplicable project is an invalid selection, and cooldown or an unavailable central reader is an unavailable resource
- **AND** the native RPC and web client preserve the specific domain code and a bounded diagnostic

### Requirement: Persisted timestamps represent valid time

OpenCrew-owned timestamp strings SHALL represent valid UTC instants while preserving supported valid historical representations. Newly generated timestamps and time-based decisions SHALL use one controllable clock source. Invalid retained timestamps MUST produce bounded record diagnostics without rewriting evidence or inventing a receipt time.

#### Scenario: Invalid timestamp is encountered

- **WHEN** a retained timestamp contains non-date text
- **THEN** validation preserves the original record and reports the affected source and field without admitting a mutation based on that record

#### Scenario: Controlled time advances

- **WHEN** the supplied clock advances during an execution and a new receipt or fallback failure timestamp is generated
- **THEN** the timestamp reflects that same clock while existing native message times retain their original meaning

#### Scenario: Valid historical timestamp is loaded

- **WHEN** a supported retained record contains a valid UTC timestamp string
- **THEN** it remains readable without changing its identity, recorded time or authorization status

### Requirement: PR action identity represents the remote mutation target

Each retained PR action SHALL have a validated target specific to its action kind and bound to its execution, repository, PR and applicable delivered head. Discussion actions SHALL retain the applicable source/thread revisions and prepared content identity; reviewer actions SHALL retain the selected user/team request lifecycle; CI reruns SHALL retain the exact workflow, run ID and source attempt. Invalid or incompatible target combinations MUST be rejected before mutation. Finding IDs and unrelated action fields MUST NOT create different identities for the same workflow-attempt rerun.

Multiple eligible findings for one workflow attempt SHALL contribute evidence to one logical rerun and one finite reservation. Retry, restart, pause/resume, repeated polls and additional job findings MUST NOT allocate another reservation or submit the same attempt again. Different workflow runs or later attempts SHALL remain distinguishable and require their own eligibility and remaining budget. Semantic target reuse MUST NOT grant permission to send under a stale generation, changed head or changed authority. Historical budget usage MUST NOT be silently reduced by normalization.

#### Scenario: Two failed jobs belong to one attempt

- **WHEN** two classified eligible findings point to the same workflow run and source attempt
- **THEN** one logical rerun retains both finding revisions, reserves one budget slot and admits at most one remote rerun submission even while the source still reports the original attempt

#### Scenario: The same rerun is inspected after restart

- **WHEN** reconciliation restarts while a rerun for the current source attempt is awaiting a subsequent attempt
- **THEN** it reuses the retained action and reservation and does not submit another rerun merely because no newer attempt is visible yet

#### Scenario: Distinct runs fail

- **WHEN** eligible findings refer to two different workflow run identities
- **THEN** the system treats their reruns as independent targets and applies eligibility and finite budget to each

#### Scenario: Pause changes control generation

- **WHEN** a paused execution resumes with the same retained rerun target and no new run attempt
- **THEN** it locates the original action without a duplicate reservation while rechecking current authority before any definitely unsubmitted action can be sent

#### Scenario: A later attempt also fails

- **WHEN** an observed subsequent attempt completes unsuccessfully
- **THEN** a further rerun requires a newly assessed eligible attempt and remaining budget, and the earlier rerun is not treated as proof of CI success

### Requirement: PR action evidence distinguishes preparation from submission

The action contract SHALL distinguish definitely unsubmitted preparation, durable submission admission, awaiting remote postcondition, confirmed effect and uncertain possible effect. Read-only identity, source and permission failures before send admission SHALL retain a definitely unsubmitted reason and remain eligible for bounded preparation retry when their classification permits it. Permanent denial or stale evidence SHALL remain an explained refusal or superseded target rather than an unbounded retry loop. An unchanged approved target SHALL retain its bound human authorization through a preparation retry; changed payload, identity or authority MUST require fresh validation and applicable authorization.

The system SHALL persist exact target and submission admission before the mutating command begins, recheck current control authority before admission, and preserve that admission across interruption. A generic failure, timeout or malformed response after admission SHALL remain potentially submitted unless explicit source evidence proves no effect. Recovery of a potentially submitted action SHALL observe its exact postcondition and MUST NOT blindly resend it. Typed outcome evidence SHALL determine retry eligibility; free-text error matching MUST NOT establish that a write was never sent. Tool and observer results SHALL accurately distinguish retryable preflight work from uncertain writes without performing mutations during reads.

#### Scenario: Permission lookup fails before a reviewer request

- **WHEN** an approved reviewer action cannot complete a read-only permission lookup before submission
- **THEN** it remains definitely unsubmitted with a bounded reason and, after the lookup recovers and current validation succeeds, submits once under the unchanged approval and action identity

#### Scenario: A reviewer is permanently ineligible

- **WHEN** a complete permission observation proves the selected reviewer cannot be requested
- **THEN** the system reports a definite unsubmitted refusal and does not treat it as an ambiguous sent request or repeatedly retry it without a relevant change

#### Scenario: The process stops after send admission

- **WHEN** a process stops after durable submission admission but before a success receipt is retained
- **THEN** recovery treats the effect as potentially submitted even if no mutating command can be proved to have started

#### Scenario: The reply response is lost after submission

- **WHEN** a discussion reply may have been posted but its command response is unavailable
- **THEN** recovery observes the exact discussion using the retained action marker, authenticated author and prepared body, and does not post another reply without authoritative resolution of the prior effect

#### Scenario: The target changes while preparation is pending

- **WHEN** the PR head, source revision, prepared payload or required authority changes before send admission
- **THEN** the previous approval cannot authorize the changed request and no write occurs under stale evidence

#### Scenario: An observer displays a preflight failure

- **WHEN** a ticket or tool reads an action whose permission preflight is temporarily unavailable
- **THEN** the output identifies it as unsubmitted preparation requiring retry, does not claim an uncertain remote write, and performs no action as a side effect of the read

### Requirement: Retained updates preserve independently committed changes

Each execution update SHALL identify its owned changes and applicable revision, generation and operation. A stale replacement MUST be rejected without mutation; a permitted scoped update SHALL apply to current retained state and preserve independently committed fields, including field deletion. Concurrent controllers MUST enforce the same contract across processes.

#### Scenario: Stale replacement follows a newer update

- **WHEN** an execution is read, newer retry instructions are committed, and the older execution is submitted with an unrelated error update
- **THEN** the stale replacement is refused or its explicitly owned error update preserves the newer instructions
- **AND** no unowned field is restored or deleted by the stale value

#### Scenario: Independent obligations change during finishing

- **WHEN** a decision is committed while another operation prepares finishing evidence
- **THEN** committing that finishing evidence preserves the decision and any other independently committed evidence

#### Scenario: Update crosses a control boundary

- **WHEN** pause, replacement or another control action changes the applicable generation or operation before a prepared update commits
- **THEN** the prepared update is rejected without changing the new owner's state or admitting another side effect

#### Scenario: Two processes update distinct evidence

- **WHEN** independent processes concurrently update permitted disjoint execution fields
- **THEN** the committed result retains both changes or reports an explicit conflict requiring a fresh update without silently losing either committed value

### Requirement: Refactoring retains evidence and immutable identities

Internal restructuring SHALL preserve supported stored identities, approval bindings, captured policy and schema evidence, histories, uncertain effects and unknown additive evidence under the current version-1 contracts. New update interfaces MUST enforce the existing append-only and immutable-evidence rules. Unsupported data MUST remain preserved and unavailable for mutation.

#### Scenario: Existing execution resumes after upgrade

- **WHEN** an installation restarts on a compatible version-1 store while work has a pending approval, uncertain admission, external custody or incomplete cleanup
- **THEN** restart retains those exact obligations and identities without replay, fabricated historical evidence or new authorization

#### Scenario: Scoped update attempts to rewrite history

- **WHEN** a scoped write removes a prior reply, changes captured report inputs or replaces an immutable approval or publication identity
- **THEN** validation rejects the write and preserves the original record

#### Scenario: Future additive evidence is retained

- **WHEN** a compatible version-1 record containing unrecognized additive evidence receives a supported owned-field update
- **THEN** that evidence remains intact rather than being silently discarded

### Requirement: Boundary projections retain typed meaning

Application boundaries SHALL validate their fixed operation inputs and outputs from owned contracts. Browser, native and saved-document projections SHALL retain intentional bounds, omissions, brands, timestamp meaning and classified failures. Internal restructuring MUST NOT expose an arbitrary native operation proxy or accept additional mutation authority.

#### Scenario: One resource crosses native and browser transports

- **WHEN** an owned task, decision or artifact is projected through both supported transports
- **THEN** its identities and consumed fields agree while documented browser bounds and excluded private fields remain enforced

#### Scenario: Malformed operation reaches a typed boundary

- **WHEN** a request contains an invalid selection, unsupported operation or forbidden extra field
- **THEN** the existing declared failure contract rejects it before native mutation or foreign-resource access

#### Scenario: Controlled clock supplies a new adapter receipt

- **WHEN** the supplied clock advances and an adapter generates a new receipt or observation timestamp
- **THEN** the new time uses that clock while existing retained and native timestamps keep their original meaning

### Requirement: Support only current AX execution formats

Direct Substrate, private-template AX adapter, AX launch intent v2, qualification v3 and application enrollment v1 formats SHALL be unsupported for active execution. Ordinary reads SHALL preserve unsupported bytes without migration or fabricated custody. Unsupported history need not be decoded or projected. Transition SHALL use explicit owned-resource cleanup and fresh state, not a drain handler. Compatibility for unrelated supported product records SHALL remain unchanged.

#### Scenario: Experimental execution state is loaded

- **WHEN** a project, execution, setup or retained worker resource uses the removed direct or private-template execution format
- **THEN** ordinary record diagnostics identify unsupported data without migrating it, reading its legacy execution history, contacting its resources or creating AX custody; the supported transition is fresh state, and any retirement of unsupported external resources remains an explicit administrator operation

#### Scenario: Previous AX tooling state is encountered

- **WHEN** startup, diagnosis or bounded Task observation encounters launch intent v2, qualification v3 or application enrollment v1 instead of the new supported v3, v4 and v2 respectively
- **THEN** it preserves the prior bytes, reports the unsupported format and explicit cleanup/fresh-enrollment action, and refuses active continuation, new admission or automatic rebinding

#### Scenario: An operator performs the clean cutover

- **WHEN** the operator explicitly cleans selected owned work and prepares fresh controller state and qualification
- **THEN** new work uses the new workload-bound contract while current model credentials, latest gateway login/key state, private backups and unrelated resources remain preserved

#### Scenario: Startup encounters incompatible state

- **WHEN** the application starts with incompatible AX tooling state
- **THEN** the incompatibility does not authorize implicit reset, resource deletion, key rotation or acquisition of authority from today's configuration

### Requirement: Provisioned execution resources require AX custody

Supported provisioned worker, verifier and setup records SHALL include their AX installation, atespace, Task UID, underlying actor UID and profile identity. Records that omit required custody or mix removed template fields with AX identity MUST be rejected before external use. A pending preparation record without an allocated resource SHALL remain valid without fabricated resource identity.

#### Scenario: A worker resource omits Task identity

- **WHEN** a saved provisioned worker has an actor name and UID but lacks its required AX custody
- **THEN** decoding rejects it before worker access, observation, lifecycle mutation or prompt admission and does not supply today's configuration as historical evidence

#### Scenario: Obsolete fields accompany otherwise valid custody

- **WHEN** a resource contains private-template fields alongside a valid AX Task binding
- **THEN** it is rejected as unsupported rather than stripping the obsolete fields to make it appear current

#### Scenario: Preparation is awaiting resource allocation

- **WHEN** a supported preparation intent has not yet provisioned a resource
- **THEN** it remains representable without a fake Task, actor or profile identity and cannot authorize worker access until actual custody is recorded

### Requirement: Interactive reviews expose only committed revisions

Review observations SHALL distinguish committed revisions, pending publication and unavailable evidence. A reserved revision MUST NOT be presented by the list, direct reads or transcript attachments as committed until its record, referenced assets and required association are durable. Publication SHALL preserve the prior committed revision until that point.

#### Scenario: A replacement publishes while a user reads the review

- **WHEN** an existing review has a committed revision and a replacement awaits its required association or final commit
- **THEN** a default read still selects the prior committed revision subject to its normal source checks
- **AND** an explicit read of the reserved revision identifies pending or unavailable publication without disclosing it as committed

#### Scenario: The first review publication is interrupted

- **WHEN** a review has a durable reservation and no committed revision
- **THEN** observers have no new committed review until publication completes, and any explicit pending observation carries the corresponding status

### Requirement: Interactive review publication reconciles the original identity

Retry and restart SHALL reconcile compatible pending review publications using the same session, native call, source, revision and content identities. Stale retries and corrupt evidence MUST NOT overwrite a newer commit. Failure to reconcile SHALL retain a scoped diagnostic and preserve independently readable reviews.

#### Scenario: Restart follows a partial publication

- **WHEN** the owner stops after reservation or after an immutable write before the commit becomes visible
- **THEN** recovery publishes the same revision once or exposes the unresolved evidence and preserves its identity for retry
- **AND** existing feedback drafts, response reservations and native admission receipts keep their original identities

#### Scenario: A supported earlier record contains a pending head

- **WHEN** the service reads a supported retained head from an earlier installation after an interrupted publication
- **THEN** it recovers proven committed evidence or reports it unavailable without inventing a commit, reusing another native call or downgrading the current revision

#### Scenario: A pending review cannot be reconciled

- **WHEN** a retained pending review has inconsistent identity or required evidence is unavailable
- **THEN** recovery retains a diagnostic for that review and permits independent reviews to remain readable and recoverable

### Requirement: Lifecycle filesystem checks distinguish absence from failure

OpenSpec archive and owned worktree provisioning SHALL interpret only confirmed absence as missing. Failed observation of a required path or directory listing MUST preserve its failure classification and stop the dependent creation, archive or success decision until the evidence can be read.

#### Scenario: A directory is genuinely absent

- **WHEN** an expected first-use archive or worktree directory is confirmed missing and all other preconditions are satisfied
- **THEN** the operation follows the supported missing-directory path

#### Scenario: A listing cannot be read

- **WHEN** permission or I/O failure prevents checking for existing archives or orphan worktrees
- **THEN** the operation reports the failing observation and performs no dependent archive or worktree creation

#### Scenario: Archive completion cannot be observed

- **WHEN** checking the active change after an archive operation fails for a reason other than confirmed absence
- **THEN** the controller retains an unresolved archive result and does not record successful completion

### Requirement: Preserve the origin of inbox storage failures

A local inbox index read, decode or transaction failure SHALL surface as a typed local failure. Only evidence from the remote service may establish a remote cooldown or access revocation. Existing committed task and source-link identities SHALL survive local failures.

#### Scenario: Indexed data cannot be decoded

- **WHEN** a scan or summary contains malformed JSON
- **THEN** the read reports a local data failure, preserves the stored evidence and leaves remote access state unchanged

#### Scenario: A write fails during refresh or assignment

- **WHEN** a local write fails while applying a remote page, recording its diagnostic, or linking a source to a newly created task
- **THEN** the caller can identify the local failure and any open transaction rolls back its partial changes
- **AND** retrying an assignment continues to use its original source and request identity

### Requirement: Lifecycle creation requires evidence of absence

Lifecycle decisions that depend on absence of a retained clone, clone intent, pending checkout or OpenSpec change directory SHALL distinguish a missing entry from an unreadable or unusable entry. An inconclusive probe MUST stop the dependent creation or adoption step and preserve existing evidence.

#### Scenario: A path is unreadable or is a dangling link

- **WHEN** the controller checks an existing entry and cannot inspect it or verify the required identity
- **THEN** it returns a typed diagnostic before issuing the dependent clone or change-creation command

#### Scenario: An entry is genuinely missing

- **WHEN** the entry is absent and the existing ownership, intent and schema checks permit creation
- **THEN** the normal authorized creation path remains available

### Requirement: Prepare diagrams from compact exact source selections

An authorized read of a diagram-bearing surface revision SHALL supply its content digest for preparation. The browser’s preparation identity SHALL depend on bounded source identifiers, revision and digest, independent of the size of the surface. The preparation owner SHALL verify the exact retained source before returning assets.

#### Scenario: Open a surface written before digests were exposed

- **WHEN** the workspace opens a historical or current committed surface that contains diagrams
- **THEN** the read supplies the digest of that revision, allowing preparation without encoding its body in a request or cache key and without rewriting the stored publication.
- **AND** an unavailable revision or incorrect digest cannot return assets from another source.

#### Scenario: Concurrent readers request the same diagram revision

- **WHEN** multiple readers in the same session request preparation for the same exact source
- **THEN** they can share the request while a reader switching revisions receives only the newly selected assets.
- **AND** unmounting the last subscriber releases the pending read, and frozen reports with prepared assets render without a live request.

### Requirement: Generate AX protocol contracts from pinned upstream definitions

AX wire request, response and service contracts SHALL derive from the qualified upstream protocol and its pinned dependencies. Application callers SHALL receive compile-time checking of supported method names, request fields and response types. Generated wire types MUST NOT substitute for validation of application custody, workload or retained authority.

#### Scenario: A caller uses an unsupported method or request

- **WHEN** application code calls an AX operation with an unsupported method, misspelled field or incompatible field type
- **THEN** the required type check rejects the caller before it can ship as a runtime-only protocol failure

#### Scenario: The wire response is structurally valid but belongs to another resource

- **WHEN** AX returns a decodable Task with another Task UID, actor UID or installation binding
- **THEN** application validation refuses its use without treating successful protocol decoding as custody proof

### Requirement: Preserve canonical AX value meaning across generated decoding

The AX adapter SHALL preserve the intended meaning of enums, optional and default-valued fields when projecting generated messages into application evidence. Equivalent launch and shared-resource inputs SHALL have stable canonical identities across request construction and observed responses. Server-assigned session IDs MUST NOT change immutable launch identity.

#### Scenario: A response omits default-valued fields

- **WHEN** an equivalent AX response omits or materializes protocol defaults, optional containers or enum representations
- **THEN** the application projection retains the same documented meaning and equivalent launch and resource content produce the same canonical identity

#### Scenario: AX assigns a Task session ID

- **WHEN** a newly observed Task includes the server-assigned session ID absent from its original launch request
- **THEN** the original launch identity remains valid while changes to relied-upon commands, environment, workload or resource bindings are still detected

### Requirement: Resolve Git evidence through a typed read

Consumers of external Git commit and tree identities SHALL decode command results before using them as workflow evidence. Malformed successful output, command failure and valid evidence that conflicts with the expected identity SHALL retain distinguishable meanings. Invalid output MUST NOT become a defect or advance a checkpoint.

#### Scenario: Git returns success with a malformed object ID

- **WHEN** a candidate, planning, setup or visibility read receives a successful revision lookup with a malformed commit or tree ID
- **THEN** the caller observes a typed invalid-evidence failure and no invalid ID is retained or used to advance work

#### Scenario: An object ID is valid

- **WHEN** a supported SHA-1 or SHA-256 ID is returned
- **THEN** the read preserves the validated ID and its object kind, and a mismatch with the captured candidate or tree keeps its existing domain diagnostic

### Requirement: Validate team session storage before granting access

Team session and preview-grant reads SHALL validate consumed identity, expiry and binding fields before granting access. Malformed JSON or invalid row values SHALL produce a bounded safe failure and MUST NOT select a fallback workspace, fabricate identity or authorize traffic. Supported valid stored sessions SHALL retain their original expiry and revocation semantics.

#### Scenario: Stored identity is malformed

- **WHEN** a team session row contains malformed identity JSON or unusable identity fields
- **THEN** it grants no workspace or preview access and the failure exposes no identity payload or credentials

#### Scenario: Stored expiry is invalid

- **WHEN** a session or preview row contains an invalid expiry value
- **THEN** it cannot become a live session through numeric coercion or an optimistic default

### Requirement: Session and credential decisions share controllable time

Application-owned login, session, preview and credential time decisions SHALL use a controllable time source with explicit units. Absolute expiry and persisted retry times SHALL retain epoch meaning; elapsed waits and cache ages SHALL use elapsed time. Completing a slow renewal MUST NOT reuse a stale pre-renewal time to admit already expired credentials.

#### Scenario: Controlled time reaches session expiry

- **WHEN** the application clock reaches a session's original absolute expiry
- **THEN** new access is denied and its workspace and preview connections close while other valid sessions and admitted work remain intact

#### Scenario: Renewal completes after candidate expiry

- **WHEN** renewal returns material that has become expired or unusably close to expiry during the request
- **THEN** the application withholds access using current time and preserves the applicable credential-wait classification

#### Scenario: Persisted credential state survives restart

- **WHEN** a supported seconds-based credential receipt is read after restart
- **THEN** its expiry and retry deadlines keep their original units and meaning

### Requirement: Typed identities preserve distinct domain meanings

Typed integration contracts SHALL distinguish resource incarnations, submission identities, browser capability values and computed digest purposes where interchange would change meaning. Supported serialized values, accepted identity grammars and canonical bytes SHALL remain compatible; stronger types MUST NOT manufacture historical identity or change a stored hash.

#### Scenario: A caller interchanges resource identities

- **WHEN** a typed caller supplies an installation identity where a Task identity is required, or a browser token where a stored digest is required
- **THEN** the contract rejects that interchange before runtime use

#### Scenario: Existing captures cross an upgraded adapter

- **WHEN** a supported agent capture, web receipt or assignment is read and encoded by the new typed adapter
- **THEN** its IDs, digest inputs, canonical hash, omissions and authorization bindings remain unchanged

### Requirement: Decode consumed external fields and event payloads

Kubernetes observations, gateway stream events, team configuration and application-owned observation events SHALL validate consumed fields before use. Unrelated additive upstream fields SHALL remain compatible. Invalid data SHALL yield a source-specific bounded failure without qualification, a partial success claim or replacement of newer valid observer state.

#### Scenario: Native JSON is valid but has the wrong shape

- **WHEN** a native identity or qualification observation lacks a required consumed field
- **THEN** the operation reports invalid evidence and creates no qualification or resource authority

#### Scenario: A gateway event is malformed

- **WHEN** a bounded gateway stream contains invalid JSON or incompatible tool-call fields
- **THEN** the probe fails safely without retaining secret response bodies or claiming successful tool invocation

#### Scenario: Custom freshness event has invalid ordering fields

- **WHEN** an observer receives a malformed freshness or connection event
- **THEN** it preserves its last valid state and follows bounded repair behavior without interpreting the event as authority

### Requirement: Domain recovery uses typed failure identity

Recoverable AX, credential and renderer outcomes SHALL carry machine-readable failure identity independent of diagnostic wording. Recovery SHALL use that identity and applicable submission evidence. Public codes and bounded safe messages SHALL remain compatible, and unexpected defects, cancellation and mixed failure causes SHALL retain their distinct meanings.

#### Scenario: Renderer wording changes

- **WHEN** a renderer returns the same syntax, limit or forbidden-resource failure with different human-readable text
- **THEN** its public status remains the same without matching message fragments

#### Scenario: Cleanup defects accompany cancellation

- **WHEN** an operation ends with cancellation and an independent failure or cleanup defect
- **THEN** diagnostics preserve both meanings instead of relabeling the whole outcome as ordinary cancellation or a retryable wait

### Requirement: Initialize fresh storage schemas directly without migration ladders

The work-graph SQLite database SHALL initialize directly at schema version 1 with all current tables, columns and indexes, and SHALL reject incompatible versions cleanly instead of executing incremental upgrade ladders. Plugin-owned execution, project, setup, surface and review records SHALL validate exclusively against their current version-1 contracts without reading or writing legacy fallback keys.

#### Scenario: Fresh work database is opened

- **WHEN** a new work database is created on an empty path
- **THEN** all current work, dependency, batch, inbox and thought tables and indexes are created directly at schema version 1

#### Scenario: Database or record has an unsupported schema version

- **WHEN** the runtime opens a database or reads a durable record whose schema version does not match the current version
- **THEN** the incompatible version is rejected or isolated as an unavailable diagnostic without attempting a legacy migration

### Requirement: Validate version-1 durable records directly

Every plugin-owned execution, project, setup, operation, decision and attention record SHALL validate directly against its current version-1 contract without pre-versioning normalization or legacy archival. Records missing the required version, using an unknown version or representing an impossible state MUST remain preserved and unavailable for mutation, with actionable diagnostics.

#### Scenario: Current version-1 execution is loaded after restart

- **WHEN** a valid version-1 execution with pending approval is loaded after restart
- **THEN** decoding retains its native IDs, fingerprints, approval state and claim without issuing a new authorization

#### Scenario: Unversioned or corrupt record is encountered

- **WHEN** a scan encounters a record missing schema version 1 or failing current validation
- **THEN** the record remains preserved and visible as unavailable for mutation while other valid executions remain inspectable

### Requirement: Normalize work creation requests under one strict contract

Work creation arguments, normalized creation requests and persisted retry inputs SHALL derive from one owned family of validated contracts without legacy omitted-field fallback decoders. Normalization SHALL preserve title/description trimming, priority bounds, sorted unique dependencies, workflow/scope/report identity and the Supervisor-scoped implicit request key. Invalid inputs MUST NOT create partial graph or request records.

#### Scenario: Equivalent creation is retried

- **WHEN** the same request is retried with whitespace-normalized goal text or reordered duplicate dependencies
- **THEN** it resolves to the original normalized request and issue rather than creating independent work

#### Scenario: Saved request contains malformed data

- **WHEN** a persisted retry input cannot be decoded according to the current request contract
- **THEN** the system reports the invalid source without rebinding the request ID or changing the original issue
