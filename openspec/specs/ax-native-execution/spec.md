# ax-native-execution Specification

## Purpose

Run Abra's managed coding work through one supported AX architecture, with qualified environments, explicit operator setup and preserved workflow and preview guarantees.

## Requirements

### Requirement: Delegate managed execution to AX

Every managed worker SHALL use an AX Task. AX SHALL own Task provisioning, lifecycle, Workspace preparation and Gateway binding. The supported deployment SHALL use an isolated installation with one trusted controller. Routine Abra operation MUST NOT manage Substrate actors, per-worker templates or egress resources directly.

#### Scenario: An operator starts managed work

- **WHEN** a configured repository admits a writer, command verifier, setup worker or independent Review
- **THEN** it uses an AX Task under the captured installation and has no selectable direct execution backend

#### Scenario: Infrastructure observation is required

- **WHEN** Abra needs native networking, worker capacity observation or physical-absence confirmation after an ambiguous AX operation
- **THEN** it uses its scoped authenticated platform access without gaining actor, template or egress mutation authority

### Requirement: Bind operations to captured resource identities

Every provisioned resource SHALL retain its AX installation, atespace, Task UID, underlying actor UID and qualified profile identity. Operations SHALL validate captured resource and launch identities before lifecycle mutation, worker input/RPC delivery or preview access. Bounded read-only validation observations SHALL remain permitted. Pending preparation SHALL differ from provisioned resources. Uncertain mutations MUST be reconciled before repetition.

#### Scenario: A Task name is reused

- **WHEN** a lifecycle, worker RPC or preview action encounters another Task or actor incarnation under the recorded name
- **THEN** it refuses access before mutation or input delivery and preserves the original ownership evidence

#### Scenario: A create or delete reply is lost

- **WHEN** Abra cannot establish whether a Task mutation completed
- **THEN** it observes the original Task and applicable physical actor postconditions before retrying or releasing custody, without allocating a replacement blindly

#### Scenario: Restore contains inconsistent identities

- **WHEN** restored AX metadata disagrees with a supported execution's captured Task or actor UID
- **THEN** recovery refuses mutation and does not adopt the restored successor

### Requirement: Share preparation while preserving exact source

Tasks SHALL inherit a qualified versioned Workspace profile with independent writable state. Reusable preparation SHALL exclude native sessions and credentials. Repository-specific setup SHALL follow import of the exact captured source, including unpublished local candidate commits. Abra MUST NOT require remote publication to prepare a verifier or Review.

#### Scenario: Two Tasks share a Workspace

- **WHEN** separate Tasks start against one prepared Workspace
- **THEN** they reuse the qualified preparation while one Task's edits and sessions cannot appear in the other

#### Scenario: A candidate exists only locally

- **WHEN** fresh command verification or independent Review receives an unpublished candidate
- **THEN** it inspects the exact captured head after the required source and setup ordering, without publishing that head first

### Requirement: Keep credentials outside managed worker state

Real model credentials SHALL remain in the standard platform credential provider and reach approved HTTPS origins through Gateway injection. Worker configuration and Task metadata SHALL contain placeholders only. Routine controller access MUST NOT read publishing or model secrets. Native control SHALL authenticate through the qualified platform route.

#### Scenario: An authorized worker calls its provider

- **WHEN** a writer calls an approved model origin
- **THEN** the platform injects the required credential without exposing its real value in the guest, Task metadata, retained logs or browser responses

#### Scenario: Another principal attempts access

- **WHEN** a neighboring worker or unauthorized caller attempts native control, direct-route bypass or disallowed model egress
- **THEN** it is denied before receiving protected data or controller authority

#### Scenario: Credential access changes

- **WHEN** an operator rotates a provider key or withdraws one captured Task's effective access
- **THEN** refresh obeys the qualified bound and withdrawal is confirmed for that Task while another authorized Task can continue; a Gateway declaration edit alone is not reported as live revocation

### Requirement: Preserve coding continuity and acceptance gates

AX execution SHALL preserve one admitted prompt across uncertain replies and controller restart, running-tool memory continuity on explicit resume, assignment and capacity ownership, independent exact-head checks and Review, and delivery approvals. Supported AX history SHALL remain available after confirmed retirement. Deletion MUST follow required evidence preservation.

#### Scenario: A reply is lost before pause and restart

- **WHEN** an admitted prompt's reply is lost and the controller restarts after pausing inside a tool
- **THEN** explicit resume continues the original tool with one admitted prompt and candidate, without a second writer or lost custody

#### Scenario: A coding workflow finishes

- **WHEN** a full-spec or lightweight execution completes its required checks, independent Review and approvals
- **THEN** delivery uses the exact verified head and retirement preserves complete retained history before releasing its resource

### Requirement: Preserve iframe previews with lifecycle revocation

Abra SHALL expose the current running writer's declared application port through its authenticated preview gateway, supporting iframe HTTP, streaming and WebSocket traffic. Preview access MUST NOT expose platform credentials or verifier ports. Abra-managed pause, role handoff and retirement SHALL revoke and drain preview traffic before their lifecycle transition.

#### Scenario: The user opens a running application's preview

- **WHEN** the current writer serves an app on its declared preview port
- **THEN** its iframe can load the app and use streaming responses and WebSockets through the authenticated tunnel

#### Scenario: Preview access survives in a browser tab

- **WHEN** Abra pauses, hands off or retires the captured writer while its preview remains open
- **THEN** old HTTP and upgraded connections lose access and cannot resume the worker or reach a successor; opening a preview for stopped work requires explicit resume

### Requirement: Provide persistent AX enrollment

Explicit Abra enrollment SHALL publish or reuse owned application definitions against the supported native AX-local installation. AX SHALL own platform installation, lifecycle and bundled versions. Enrollment SHALL emit private persistent configuration, check ownership/conflicts before writes and preserve native default credential/access grants. Startup and offline commands MUST NOT enroll or start infrastructure implicitly.

#### Scenario: An operator prepares a persistent installation

- **WHEN** the operator starts the supported stock AX-local platform and supplies the approved immutable worker image and private enrollment inputs
- **THEN** enrollment reports captured installation/shared-resource identities, scoped persistent access and configuration usable after restart, without a second platform or acceptance-fixture dependency

#### Scenario: Enrollment is repeated or conflicts

- **WHEN** enrollment encounters existing matching definitions or different resources under the intended identities
- **THEN** it respectively reuses them or reports the conflict without rotating credentials, replacing active resources or claiming success for unverified inputs

#### Scenario: Shared defaults or prerequisites differ

- **WHEN** required credential-provider policy, HTTPS trust or native access declarations are unavailable or differ from relied-upon inputs
- **THEN** enrollment or diagnosis reports the explicit required action, preserves native default grants and unrelated Studio workloads, and grants no qualification through a whole-policy replacement or implicit runtime repair

### Requirement: Issue qualification only from applicable evidence

Qualification SHALL be generated from passing probes of the actual installation, pinned version, Workspace/profile recipe and intended access boundary. It SHALL identify approved workloads and public provider configuration. Relevant input drift SHALL prevent admission until requalified. Failed or interrupted qualification MUST NOT issue authority for unproven inputs.

#### Scenario: An operator qualifies a persistent Workspace

- **WHEN** its supported continuity, shared preparation, native authentication and workload-specific credential isolation probes pass
- **THEN** the operator receives a machine-produced qualification record bound to those inputs and no hand-authored receipt is required to admit work

#### Scenario: A definition changes or a probe fails

- **WHEN** a relevant qualified definition changes, or required probes fail or are interrupted
- **THEN** admission remains blocked for unqualified inputs, an earlier receipt cannot authorize the changed configuration, and bounded failure evidence identifies the next action

#### Scenario: Qualification runs beside existing work

- **WHEN** qualification allocates temporary Tasks, test credentials or other probe resources
- **THEN** it uses dedicated owned identities, registers cleanup before allocation, retains sanitized evidence and cleans only its probes without rotating existing provider keys or disrupting existing work

### Requirement: Bind qualification to approved access declarations

Qualification SHALL bind the relied-upon Workspace/profile, Gateway identities and specifications, enrolled principal and declared access-policy identity. Admission SHALL check these bindings against its intended configuration before Task creation. Command-only qualification SHALL record its Gateway selection, including explicit absence. Secret values MUST NOT enter receipts; rotation of a value behind an unchanged approved reference SHALL remain supported.

#### Scenario: A configured Gateway differs from the qualified one

- **WHEN** a repository changes Gateway, a Gateway is recreated or edited, or enrollment or a relied-upon access-policy declaration changes
- **THEN** admission refuses the mismatched qualification before creating a Task or admitting a prompt, even if the Workspace is unchanged

#### Scenario: A secret value rotates behind its existing reference

- **WHEN** only the value of an approved provider secret changes
- **THEN** existing qualification does not require the real value or a new receipt, and refresh follows the qualified provider behavior

### Requirement: Observe explicitly qualified access policy

Qualification SHALL enumerate a finite set of relied-upon non-secret policy declarations with stable identities and content fingerprints. Enrollment SHALL grant narrow read-only observation of those declarations. Admission SHALL reject changed, replaced or unavailable policy inputs. This contract MUST NOT require computing all effective cluster authorization or reading Secret values.

#### Scenario: An installation captures its access declarations

- **WHEN** an administrator enrolls an installation for qualification
- **THEN** its declared inputs identify the controller access Roles and Bindings, AX API isolation NetworkPolicy, Substrate viewer binding, credential-provider namespace policy and applicable public HTTPS trust declarations; routine access can observe the named declarations without policy mutation authority

#### Scenario: A captured policy is changed or cannot be observed

- **WHEN** a named policy declaration has a different identity or content fingerprint, or its read fails
- **THEN** admission and doctor report the changed or unverified input and grant no new worker authority from the previous qualification

### Requirement: Diagnose AX readiness without executing work

Doctor SHALL provide bounded per-installation results for missing setup, authenticated connectivity, installation identity, declared shared resources and applicable qualification. Results SHALL distinguish observed readiness from unavailable checks and include actionable safe diagnostics. Doctor MUST NOT install, repair, resume, allocate Tasks, read model secrets or admit prompts.

#### Scenario: A configured installation is ready

- **WHEN** doctor can authenticate and validate its declared resources and qualification
- **THEN** it reports those observations separately from untested provider-request success without creating a worker

#### Scenario: One installation is unavailable

- **WHEN** configured access is missing, denied, unreachable, mismatched or unqualified
- **THEN** doctor reports the specific blocker with an unsuccessful command outcome, continues independent checks and makes no lifecycle mutation

### Requirement: Bind Task recovery to its original workload

Task creation SHALL retain an explicit workload bound to its operation and launch evidence. Provisioning recovery SHALL verify the requested workload against that evidence before returning a resource or granting access. Writer and command-only workloads MUST NOT be interchangeable, even when their other operation inputs match.

#### Scenario: Command recovery encounters a writer

- **WHEN** an existing writer Task is requested as command-only work with otherwise identical operation inputs
- **THEN** recovery refuses before resource reuse, resume or worker access, creates no replacement, and preserves the original Task and evidence

#### Scenario: Writer recovery encounters command-only work

- **WHEN** an existing command-only Task is requested as writer work with otherwise identical operation inputs
- **THEN** recovery refuses without adding model providers, changing its Gateway, admitting input or allocating another Task

#### Scenario: The original workload recovers after a lost reply

- **WHEN** creation may have completed and recovery requests the same workload and immutable inputs
- **THEN** it observes the original Task and actor, retains the original grant and custody, and does not replay the creation merely because its reply was lost

#### Scenario: A workload receipt is missing or changed

- **WHEN** retained workload or launch evidence is absent, unsupported or inconsistent with the observed Task
- **THEN** access remains unavailable with a bounded identity diagnostic and no workload is inferred from current defaults

### Requirement: Qualify the managed launch contract

Qualification SHALL exercise the same worker launch semantics used by managed provisioning for the selected workload. Workspace inheritance, commands, environment, provider placeholders, Gateway selection and immutable launch identity SHALL agree. Probe-specific identities and permissions MUST NOT grant production authority or bypass qualification on normal creation.

#### Scenario: Writer launch behavior changes

- **WHEN** the worker startup command or environment construction changes
- **THEN** qualification and managed creation observe the same updated launch semantics and each retains evidence for its own operation

#### Scenario: Command isolation is qualified

- **WHEN** qualification or managed provisioning creates command-only work
- **THEN** it uses only the captured command Gateway selection, including absence, and no writer provider configuration or model grant is inherited

#### Scenario: A managed Task is not qualified

- **WHEN** ordinary creation lacks applicable installation and workload qualification
- **THEN** it refuses before allocation even though operator qualification can allocate dedicated owned probe Tasks

### Requirement: Confirm suspension after temporary archive access

When retirement temporarily resumes a stopped Task to recover session archives, it SHALL retain the original installation, Task and actor identities through capture and suspension. Interruption, defect, timeout or lost mutation response MUST NOT authorize deletion or release ownership. Recovery SHALL reconcile the original Task and require confirmed suspension and complete archives for every affected session before deletion.

#### Scenario: An interrupted resume finishes remotely

- **WHEN** retirement is interrupted while resume is pending and AX subsequently reports that the original Task is running
- **THEN** cleanup or restart reconciliation confirms suspension of that Task; while confirmation is unavailable, custody is retained and deletion stays blocked
- **AND** recovery does not repeat the uncertain resume or act on a same-name replacement

#### Scenario: Capture or release fails

- **WHEN** archive capture fails or defects, or the suspension reply is lost
- **THEN** the controller retains recoverable evidence, reconciles the original Task and verifies archive completeness for all its sessions before any retirement
- **AND** an ordinary operator-requested resume continues to follow its own requested lifecycle

### Requirement: Bound an AX operation across acquisition and observation

An AX operation SHALL have one elapsed-time budget covering client acquisition, RPC attempts, retry waits, readiness polling and pagination. Wall-clock adjustments MUST NOT extend that budget. Exhaustion SHALL stop further owned attempts and report the original resource and applicable uncertainty without allocating a replacement.

#### Scenario: Client acquisition stalls

- **WHEN** readiness or client acquisition consumes the operation's remaining budget
- **THEN** the caller receives the bounded failure and no later RPC is dispatched by that attempt

#### Scenario: Wall time changes during resume

- **WHEN** the wall clock changes while resume waits for the captured Task's readiness
- **THEN** the elapsed budget remains bounded and the retained Task and assignment stay unchanged

#### Scenario: Inventory requires multiple pages

- **WHEN** a later inventory page would exceed the shared observation budget
- **THEN** the operation reports incomplete observation without restarting the budget or changing custody

#### Scenario: Lifecycle reconciliation uses several nested calls

- **WHEN** provision, suspend or retire performs acquisition, custody reads, mutation and subsequent postcondition reads
- **THEN** those calls consume one top-level budget, no further call is dispatched after exhaustion and any already dispatched mutation retains its applicable uncertainty

### Requirement: Propagate AX cancellation without replay authority

Canceling an AX call SHALL cancel its owned cancellable acquisition, request and retry waits and prevent further dispatch. Cancellation after mutating dispatch MUST preserve the original operation's possible effect until reconciled. Automatic transport retry SHALL remain limited to eligible read-only operations within the original budget.

#### Scenario: Read RPC is canceled in flight

- **WHEN** a caller cancels an active read RPC
- **THEN** its transport receives cancellation, its owned waits end and the attempt schedules no further RPC

#### Scenario: Caller cancels during retry delay

- **WHEN** cancellation occurs between eligible read attempts
- **THEN** the delay ends and no next attempt is sent

#### Scenario: Mutating RPC loses its acknowledgment

- **WHEN** cancellation or timeout follows create, resume, suspend or delete dispatch without a confirmed result
- **THEN** recovery observes the same captured resource and no generic retry reissues the mutation or releases unconfirmed custody

### Requirement: Resource release preserves preview revocation ordering

Closing or invalidating an assignment connection SHALL end its owned listeners and requests without authorizing resource deletion. Pause, handoff and retirement SHALL continue revoking and draining HTTP and upgraded preview connections before the AX lifecycle transition, including when a browser or transport disconnects mid-transition.

#### Scenario: Preview and worker listener are active during pause

- **WHEN** pause begins for the captured assignment
- **THEN** preview traffic and its upgraded sockets are revoked and drained before suspension, and released connection state cannot reconnect implicitly

#### Scenario: A successor reuses a resource name

- **WHEN** a cached connection remains after the captured Task or actor identity changes
- **THEN** it cannot deliver worker input or preview traffic to the successor

### Requirement: Nested AX work retains original operation ownership

All nested work for one AX action SHALL inherit its original elapsed deadline and cancellation. Reusing an observation or lifecycle helper MUST NOT implicitly create a new operation or extend the action's lifetime. After expiry or cancellation, late acquisition or response completion MUST NOT dispatch further AX mutations. Independent actions SHALL retain independent lifetimes.

#### Scenario: Nested lifecycle work omits deadline plumbing

- **WHEN** an AX action invokes nested custody, mutation and postcondition work without specifying a new deadline at each step
- **THEN** all steps remain bounded by the original action and cannot obtain a fresh timeout through default arguments

#### Scenario: Acquisition finishes after the action expires

- **WHEN** a stalled acquisition becomes available after its requesting action expires
- **THEN** that action reports its bounded uncertainty and dispatches no late mutation using the acquired connection

#### Scenario: An uncooperative RPC completes late

- **WHEN** an RPC ignores cancellation and completes after its action has ended
- **THEN** its completion cannot advance that action into another read, mutation or readiness attempt

#### Scenario: Readiness or pagination consumes the remaining time

- **WHEN** nested readiness polling, an eligible read retry or a later inventory page exhausts the original action's elapsed budget
- **THEN** the action stops scheduling further attempts without restarting its deadline or changing custody

#### Scenario: Mutation dispatch precedes cancellation

- **WHEN** cancellation occurs after a lifecycle mutation was dispatched but before its effect is confirmed
- **THEN** the original resource and possible effect remain subject to custody reconciliation and the mutation is not automatically replayed

#### Scenario: Another action uses shared acquisition

- **WHEN** one action ends while an independent eligible action still awaits the same shared connection acquisition
- **THEN** the independent action can continue under its own deadline while the ended action cannot dispatch further work

#### Scenario: Wall time changes during an action

- **WHEN** the wall clock changes while an AX action is awaiting acquisition or readiness
- **THEN** its remaining elapsed budget is not extended by that wall-clock change
