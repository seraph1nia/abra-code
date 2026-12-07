# execution-coordination Specification

## Purpose

Coordinate independent tickets safely while slow operations, routine waits, cancellation and service restarts occur on a single orchestration host.

## Requirements

### Requirement: Slow work does not monopolize shared coordination

Repository checks, external network calls, provisioning, process shutdown, resource retirement and worker report compilation or publication MUST execute without retaining a global coordination lock. Record commits SHALL fail closed unless coordination is explicitly wired, perform single-read validated commits, and avoid unnecessary full-store scans or unchanged rewrites during routine reconciliation ticks. Each slow mutating operation SHALL retain exclusive ownership of its execution until completion or confirmed interruption. Claims and capacity reservations SHALL remain atomic across independent controller processes.

#### Scenario: Unrelated work remains controllable during a long check

- **WHEN** one execution is running a check that remains active for several minutes
- **THEN** another execution can request approval, pause or retry without waiting for that check to finish

#### Scenario: Intake references a workspace idea

- **WHEN** a task includes an excerpt from a local workspace idea
- **THEN** the work database validates the excerpt in the issue creation transaction and creates no external notebook request.

#### Scenario: Duplicate advancement is attempted

- **WHEN** two controller calls try to advance the same execution concurrently
- **THEN** at most one owns its external operation and the other observes the existing operation or a bounded busy result

#### Scenario: Unchanged obligation or finishing wait is rechecked

- **WHEN** reconciliation rechecks active waits or pending decisions whose state has not changed
- **THEN** no record rewrite or cache invalidation occurs

#### Scenario: Worker report waits on slow evidence or compilation

- **WHEN** a worker report is stalled on actor evidence, Git observation, diagram compilation or artifact publication
- **THEN** an unrelated execution can commit an authorized control action before that stalled work completes

#### Scenario: Research submission contends through different entry routes

- **WHEN** eligible native-tool and actor-mailbox requests concurrently submit the same research report while publication is delayed
- **THEN** submission retains its original report identity and returns the matching result or a bounded retry outcome without circular lock waiting or duplicate publication

#### Scenario: Pause is requested during a stalled report

- **WHEN** a worker report is stalled on external work and the user pauses its execution
- **THEN** the controller can retain the stop request without waiting for that report, and subsequent report results cannot bypass the pause or replace the original paused native prompt

### Requirement: Persist operation identity before side effects

The system SHALL retain each operation's identity, execution generation, expected input evidence and status before external submission. It MUST compare these values again before committing results. Recovery SHALL inspect postconditions before repeating a mutation whose outcome is uncertain.

#### Scenario: Result arrives after a pause or revision

- **WHEN** an operation completes after the execution generation or approved input has changed
- **THEN** its result cannot advance the execution or create a valid verification receipt

#### Scenario: Crash after a successful external push

- **WHEN** a process dies after pushing the intended commit but before storing success
- **THEN** recovery recognizes the exact remote ref and records success without pushing a different commit or creating another PR

### Requirement: Routine waits resume through reconciliation

Pending CI, required review, approval forms, declared dependencies, capacity and temporary transport failures SHALL retain an explicit reason and appropriate next observation. Routine waiting MUST NOT require manual recovery after the condition clears. Ordinary file blockers found after deliverable preservation SHALL retain `cleaning`, preservation evidence and a concrete file-disposition action; they MUST NOT be escalated to unsafe recovery solely because files remain. Repeated unchanged cleanup observations SHALL use bounded reinspection and deduplicated attention rather than repeated Supervisor model turns. An explicit finish or the next eligible reconciliation SHALL revalidate and continue cleanup after disposition. Unsafe identity conflicts and uncertain external effects SHALL remain distinct and blocked.

#### Scenario: Pending CI later succeeds

- **WHEN** an authorized exact-head delivery has pending CI and a later observation reports all required conditions satisfied
- **THEN** ordinary reconciliation continues delivery without a manual retry or new approval for unchanged content

#### Scenario: Required review arrives after restart

- **WHEN** the service restarts while an execution awaits required review and review subsequently passes
- **THEN** the next eligible reconciliation resumes using retained policy and exact-head evidence

#### Scenario: Ignored files block cleanup after merge

- **WHEN** delivery preservation is verified and an unapproved ignored path prevents worktree retirement
- **THEN** both explicit finish and background reconciliation retain `cleaning` with the same actionable cleanup blocker, keeping approval and delivery receipts intact

#### Scenario: Unchanged cleanup blocker is observed repeatedly

- **WHEN** several eligible observations find the same retained paths and preservation identity
- **THEN** the blocker remains visible with bounded next observation and one deduplicated attention incident rather than repeated diagnostic turns

#### Scenario: Worktree identity changes during cleanup

- **WHEN** the retained worktree identity no longer matches the actual owned resource
- **THEN** the controller reports unsafe recovery and does not convert the identity conflict into an ordinary file wait

### Requirement: Separate compute capacity from retained resources

The system SHALL expose independent global and repository limits for active native worker turns and admitted executions. Confirmed idle input, approval and pause states SHALL release both slots and preserve the claim and worktree. Initial provisioning, worker reservations and external writer custody SHALL consume execution slots. Every returning worker SHALL reacquire capacity before native admission. Role-specific limits and uncertain admitted-worker reservations SHALL remain conservative.

#### Scenario: Held PR frees a worker slot

- **WHEN** an execution is idle awaiting merge approval and the configured execution limit is one
- **THEN** another eligible ticket can start within active-worker limits without releasing the held ticket's claim

#### Scenario: Retained-resource limit is exhausted

- **WHEN** admitted executions reach the configured execution limit
- **THEN** readiness reports that specific blocker even when active-worker slots are available

#### Scenario: Upgrade preserves the previous resource ceiling

- **WHEN** an old configuration has only max_workers and no retained limit
- **THEN** the migrated effective retained limit preserves the old ceiling until explicitly reconfigured

### Requirement: Cancellation finishes resource release safely

Process execution SHALL honor configurable command deadlines and bounded output retention. On cancellation or timeout, the execution MUST retain ownership until its child process group has stopped or an unresolved termination is explicitly reported. Lock-holder child processes SHALL report fast startup failures deterministically without hanging or treating arbitrary output as lock acquisition. Owned operation interruption SHALL persist uncertain status uninterruptibly, and preparation, preflight or external-validation failures and interrupts SHALL release unsubmitted preparing capacity reservations. A paused or interrupted native worker MUST be confirmed stopped before another writer is admitted. Raw output requests SHALL preserve meaningful whitespace.

#### Scenario: Child ignores graceful termination

- **WHEN** a check and its descendant ignore the initial termination signal
- **THEN** cleanup escalates, waits for termination and releases execution ownership only after verifying the stopped result

#### Scenario: Lock-holder child exits immediately on contention or error

- **WHEN** a child lock-holder process fails or exits with contention immediately after spawn
- **THEN** acquisition observes the exit and returns a typed lock error without hanging

#### Scenario: Owned operation is interrupted mid-flight

- **WHEN** the fiber driving an owned operation is interrupted before completion
- **THEN** finalization completes uninterruptibly to mark the operation uncertain rather than leaving it running on disk

#### Scenario: Worker admission fails or is interrupted during preflight or setup

- **WHEN** preflight, session setup or external validation fails or is interrupted before prompt admission
- **THEN** the preparing capacity reservation is released so worker slots do not leak

#### Scenario: Repository check exceeds the former blanket deadline

- **WHEN** a configured check has an explicitly longer deadline than ordinary Git or discovery commands
- **THEN** the check uses its configured deadline and remains observable without blocking other executions

#### Scenario: Output limit is reached

- **WHEN** a command exceeds the retained output budget
- **THEN** the system terminates or safely bounds the operation according to its command contract and reports the limit without allocating unbounded memory

### Requirement: Merge approval collection has an independent outcome

Collecting a matching human merge approval SHALL commit and report its exact approval receipt independently of merge, retirement and closure. The approval request MUST NOT execute those downstream operations inline. An accepted receipt SHALL remain eligible for automatic deterministic reconciliation under the existing delivery gates without another user request or Supervisor model turn. Pending or rejected forms, changed content and manual pauses MUST retain their existing authorization semantics. A repeated collection of the same accepted receipt SHALL be idempotent even if reconciliation has already advanced the execution into cleanup or completion.

#### Scenario: Approval is collected while CI remains pending

- **WHEN** the user answers the merge form for the current delivered commit and collection commits that answer
- **THEN** the tool reports approval recorded separately from delivery waiting, and later eligible reconciliation continues after CI passes without requiring another approval for unchanged content

#### Scenario: Cleanup will be blocked

- **WHEN** a matching merge approval is collected and the worktree contains unapproved ignored files
- **THEN** approval collection succeeds without attempting cleanup, and any later cleanup blocker does not invalidate or relabel the recorded approval

#### Scenario: Reconciliation already consumed the approval

- **WHEN** approval collection is repeated after that exact accepted receipt has progressed into cleanup or completion
- **THEN** it reports the existing approval and current evidenced outcomes without creating a new form, merging again or failing solely because the phase advanced

#### Scenario: Approval target changes

- **WHEN** a pending or previously accepted form refers to a different delivered commit than the current approval target
- **THEN** the controller does not apply that authorization to the changed target and retains the applicable fresh-approval or stale-checkpoint behavior

### Requirement: Approval and finish contention is an observation

When an approval or finish request cannot acquire its execution's operation ownership because another operation holds it, the system SHALL promptly return a successful classified `operation_in_progress` observation. That observation SHALL distinguish the unexecuted requested action from independently evidenced progress, include a bounded next-observation action, and identify retained operation evidence only when available. It MUST NOT claim approval was recorded, merge is pending, another server exists or the requested action is queued solely because ownership is busy. The losing request MUST NOT overwrite operation intent, steal ownership, duplicate a form or mutate the execution. Other authorization, lock-system and unsafe recovery failures SHALL retain their native failure classification.

#### Scenario: Approval races with reconciliation

- **WHEN** background reconciliation owns an execution while a merge approval collection is requested
- **THEN** collection returns `operation_in_progress` with the latest available approval/delivery observations, performs no collection itself and directs the caller to observe again and recollect only if still needed

#### Scenario: Finish races with delivery

- **WHEN** a finish call encounters an owned merge operation whose external result has not yet been confirmed
- **THEN** it reports the operation in progress and delivery unconfirmed rather than asserting that the PR is still awaiting merge or that the merge failed

#### Scenario: Retained owner evidence is unavailable

- **WHEN** execution ownership is busy but a current retained operation cannot be read reliably
- **THEN** the response labels owner details unavailable and preserves the unexecuted request distinction without inventing controller or operation identity

### Requirement: Admit ready work fairly through the existing scheduler

Configurable automatic scheduling SHALL use authoritative dependency readiness, claims, global/repository/role worker limits and retained-resource limits. It SHALL preserve priority while rotating among eligible repositories within an equal-priority group so one continuously busy repository cannot starve another. Paused work, missing authority, uncertain admission and conflicting ownership MUST prevent unsafe dispatch. One failed admission MUST NOT prevent unrelated eligible work. Cleared dependencies and released capacity SHALL be rechecked through normal reconciliation without another user prompt. Upgrades MUST preserve existing conservative automatic-scheduling settings.

#### Scenario: Three independent tasks share two worker slots

- **WHEN** automatic scheduling is authorized for three independent tasks with active worker capacity two and sufficient retained-resource capacity
- **THEN** two tasks start, the third reports its capacity reason, and releasing a slot permits the third to start automatically

#### Scenario: Dependency is not complete

- **WHEN** a task depends on an issue whose authoritative status is not closed
- **THEN** it remains dependency-blocked even if a worker claims completion

#### Scenario: Admission fails in another repository

- **WHEN** one repository's eligible task encounters a provider/configuration failure
- **THEN** eligible work in another repository can still be admitted within capacity and policy

#### Scenario: Restart occurs after native admission

- **WHEN** a retained capacity reservation has an uncertain native submission result
- **THEN** reconciliation preserves its claim/session/worktree identity and reservation until native evidence establishes the outcome

#### Scenario: Equal-priority repositories remain busy

- **WHEN** two repositories continuously offer eligible tasks at the same priority
- **THEN** successive available admissions rotate among those repositories rather than repeatedly selecting only the first one

### Requirement: Additional message turns obey execution capacity

A message admitted to an already running worker SHALL reuse that worker's existing capacity ownership. A message that would start an idle eligible worker SHALL obtain the existing role/repository/global capacity reservation before native admission. Queued or uncertain messages that can activate a worker SHALL remain conservatively counted until quiescence or cancellation is confirmed. Messaging MUST NOT revive an inactive phase, override a pause or create a second writer for the same execution. Completion observations SHALL distinguish the original assignment from outstanding message work before advancing checkpoints.

#### Scenario: Worker is busy when a message is queued

- **WHEN** an eligible running worker receives an authorized queued message
- **THEN** native queueing handles delivery without creating another worker or doubling its active slot

#### Scenario: Idle message recipient has no capacity

- **WHEN** a message would start an eligible idle worker and all worker slots are reserved
- **THEN** the intent stays pending with an accurate capacity reason instead of starting uncounted work

#### Scenario: Initial turn ends while a message is queued

- **WHEN** the assignment turn completes but an authorized message can still activate the session
- **THEN** the controller reconciles that message before releasing its capacity or admitting a conflicting lifecycle writer

### Requirement: Evaluate readiness for selected work

For intake and start by issue identity, the controller SHALL evaluate the selected issues and their direct dependencies with current admission evidence. Adding unrelated issues SHALL add zero unrelated issue rows to that readiness read. Global record health, authority, capacity, and transactional claim checks SHALL still determine whether a start can proceed.

#### Scenario: Create work in a populated graph

- **WHEN** a caller creates one issue or a batch among 1,000 unrelated issues
- **THEN** each returned item carries the readiness and blockers that the complete readiness query would give it at the same committed state, with its original identity and result ordering
- **AND** the selected readiness read fetches zero unrelated issue rows and requests neither fleet closure history nor daily completion totals

#### Scenario: A remote blocker affects a selected start

- **WHEN** a different execution consumes the last applicable slot, an unrelated malformed retained record blocks admission, or the required scheduling authority becomes unavailable after the selected issue appeared eligible
- **THEN** the controller applies the current blocker and admits zero new workers for the selected issue

#### Scenario: Intake is retried after closure

- **WHEN** an identical creation request is retried after its issue closes
- **THEN** intake returns the original issue identity and retains the existing omission of readiness for closed work

### Requirement: Preserve setup approval answers on their original form

The controller SHALL retain the setup merge form identity and delivered commit before requesting approval. An approved or rejected answer SHALL be persisted on the retained receipt for that form, including when the first request observes the answer. The merge decision SHALL use current eligibility and exact-commit authorization.

#### Scenario: Immediate approval or rejection

- **WHEN** the first request observes approval for the setup PR head
- **THEN** reloading setup shows an authorized receipt for that form and commit even if another merge prerequisite still blocks progress.
- **WHEN** the first request instead observes rejection
- **THEN** reloading setup shows the rejected receipt and no merge has been submitted.

#### Scenario: Recollect an answer after restart

- **WHEN** the answer is available natively but the caller lost the response or receipt save was interrupted
- **THEN** retry observes the same session and form, records the decision once and rechecks the owned PR head before merge.
- **AND** a pending form stays pending and its answer cannot authorize a different commit.

### Requirement: Reserve capacity only from a complete count

Every decision to consume new capacity SHALL use a complete current count of issue and setup executions under reservation coordination. Unreadable records SHALL make free capacity unknown. An unknown count SHALL prevent a new reservation or native submission and preserve existing ownership for retry.

#### Scenario: A peer becomes unreadable during a capacity wait

- **WHEN** a worker becomes eligible to retry but an issue or setup record cannot be read at reservation time
- **THEN** the operator can see that capacity is unknown and the controller retains the waiting work without submitting its prompt.
- **WHEN** the record is repaired and the applicable global, repository and role limits permit admission
- **THEN** reconciliation admits the waiting turn once with its required evidence rechecked.

#### Scenario: Setup and worker capacity have different limits

- **WHEN** all records are readable and setup requests retained capacity while a worker requests an active slot
- **THEN** each decision counts current owners against the limits applicable to that request and preserves existing uncertain reservations.

### Requirement: An execution identifies its workspace and each authorized assignment

Abra SHALL durably identify the issue base and writer actor independently of the active role. Before a remote operation with a potentially lost reply, Abra SHALL persist enough intent to recover its identity, including the generation, intended actor, session and prompt where applicable. The browser SHALL access assignments only through the authorized controller. Actor routing credentials and GitHub publishing credentials SHALL stay out of browser responses and worker prompts.

#### Scenario: Apply follows Explore and recovers a lost submission reply

- **WHEN** Explore hands off to Apply and Abra restarts after the Apply prompt was accepted but before Abra received the reply
- **THEN** Apply uses a distinct session on the same actor and checkout, with the installed dependencies still present
- **AND** Abra reconnects to the recorded Apply session, reconciles the recorded prompt and observes one execution of it.

#### Scenario: A stale actor name or generation is reused

- **WHEN** a role changes or Substrate replaces an actor under a previously assigned name, including between route lookup and request delivery
- **THEN** the stale route or credential cannot authorize a native write on the replacement, including initial session creation, and stale prompt contents cannot be read by the replacement
- **AND** Abra blocks writes when it cannot enforce the intended actor identity, reports how to recover, and discards delayed reads or reports from the previous assignment.

#### Scenario: Review requests repair

- **WHEN** independent checks and read-only Review examine a submission and repair is subsequently authorized
- **THEN** each examined the exact retained SHA on its own fresh actor using the pinned image and declared setup
- **AND** repair gets a new session on the original writer actor, and publication requires checks and Review for the candidate actually delivered.

### Requirement: Active observation recovers from missing notifications

Abra SHALL use notifications from an authenticated active assignment to refresh authoritative session state or durable worker reports. It SHALL reconcile on connection and reconnection, and recover missed notifications within its configured reconciliation interval even on a silent, still-connected stream. A replayed notification or report SHALL have at most one controller-visible effect.

#### Scenario: A question survives a lost notification and acknowledgement

- **WHEN** a worker records a scope question, its notification is dropped, and Abra restarts before the acknowledgement reaches the worker
- **THEN** the same question appears once and its receipt is recoverable without resubmitting the prompt.

#### Scenario: Suspension races with an open observer

- **WHEN** a pause overlaps an in-flight observation, queued refresh or reconnect
- **THEN** Abra finishes the pause and releases its observer, and observation issues no requests that can wake the suspended actor
- **AND** other active issues continue to make progress.

### Requirement: Abra's worker protocol validates both sides of an assignment

Abra SHALL define the accepted request and result of each Abra-specific worker operation. Each side SHALL verify the payload and the applicable assignment before performing its side effects or accepting evidence. Errors SHALL identify the failed operation to the controller.

#### Scenario: A candidate handoff is malformed or belongs to another assignment

- **WHEN** the actor receives an invalid handoff request or Abra receives an invalid candidate result, wrong base or stale generation
- **THEN** the receiving side rejects it and the issue's candidate ref, check receipts, approvals and delivery state are unchanged.

### Requirement: Credential refresh preserves execution authority

Credential refresh and transport reconnection MUST preserve existing pauses,
approvals, generation and actor UID checks, and uncertain external outcomes.
They MUST NOT send worker prompts or authorize lifecycle mutations.

#### Scenario: Credentials refresh during a paused execution

- **WHEN** current authentication becomes available
- **THEN** observation may reconnect
- **AND** pauses and approval obligations continue to block work

#### Scenario: A previous mutation has an uncertain outcome

- **WHEN** authentication is restored
- **THEN** existing postcondition recovery remains authoritative
- **AND** credential refresh does not itself replay the mutation

### Requirement: Worker report replay preserves committed effects

Worker report retries SHALL preserve their original request identity and committed effects across concurrency, lost acknowledgements and restart. Stateful report effects and their replay evidence MUST agree at commit. Changed input under the same identity MUST be refused. Replayed progress MUST retain its original observation time; keyed questions SHALL expose their current retained decision without creating another obligation.

#### Scenario: Concurrent delivery of one progress report

- **WHEN** two deliveries of the same eligible progress report, including deliveries through independent controller instances sharing retained state, pass initial observation before either commits
- **THEN** one progress effect and its original result are retained, including one observation time and any evidence identity, and the other delivery reuses that result

#### Scenario: Acknowledgement is lost after commit

- **WHEN** a progress report commits but its acknowledgement is lost and the eligible worker retries after controller restart
- **THEN** the original result is returned without advancing progress time, duplicating retained evidence or applying the mutation again

#### Scenario: Question is answered before report replay

- **WHEN** a previously committed keyed worker question has since been answered and its eligible report is retried
- **THEN** the response identifies the same current decision with its retained answer and no second question is opened

#### Scenario: Report identity is rebound

- **WHEN** a report reuses an existing tool-call identity with different input or assignment evidence
- **THEN** the controller refuses the conflicting request and preserves the original effect and replay evidence

### Requirement: Report results require current assignment authority

A worker report SHALL validate its execution, actor, session, role, prompt provenance and generation before using its request and again before committing asynchronous results or releasing an answer. Superseded results MUST NOT create valid receipts, change progress or authorize workflow advancement. Failure and recoverable rejection responses SHALL retain their existing wire meaning.

#### Scenario: Assignment changes while a report reads evidence

- **WHEN** a report starts an actor or Git read and its assignment authority is revoked before the result commits
- **THEN** the result cannot update the new assignment or receive an accepted answer under the old assignment

#### Scenario: Foreign tool provenance is supplied

- **WHEN** a report names a tool call whose native origin does not match the captured worker prompt and exact input
- **THEN** the request is refused without changing controller evidence or disclosing a successful report result

#### Scenario: Report is rejected with a recoverable domain result

- **WHEN** an eligible report receives an existing recoverable rejection such as incomplete Review coverage
- **THEN** the worker receives the same classified rejection form and can correct the request without acquiring approval, publication or lifecycle authority

### Requirement: Verifier interruption preserves owned resource custody

The controller SHALL retain creation intent before provisioning, exact verifier identity before activation, and cleanup custody across success, failure, interruption and timeout. Cancellation SHALL establish confirmed quiescence or report unconfirmed cleanup with durable custody evidence. An interrupted or superseded result MUST NOT grant verification authority. Verifier cleanup MUST preserve the writer's separate pause and continuation semantics.

#### Scenario: Actor creation precedes a lost response or failed identity commit

- **WHEN** external verifier creation may have completed but cancellation, a lost provisioning response or failed persistence prevents retaining its exact actor identity
- **THEN** restart reconciles the original durable creation intent or reports explicit provisioning uncertainty before activating an actor or provisioning a replacement
- **AND** it neither abandons the possible resource nor deletes an actor whose identity has not been verified

#### Scenario: Pause interrupts a running verifier

- **WHEN** an authorized pause interrupts an execution while its isolated verifier is active
- **THEN** the controller attempts owned verifier cleanup and reports confirmed quiescence or actionable unconfirmed cleanup
- **AND** it does not discard the actor identity, mark unconfirmed retirement successful or accept a superseded check result

#### Scenario: Cancellation occurs after activation but before a command result

- **WHEN** cancellation arrives after the verifier resumes and before a command result is retained
- **THEN** cleanup remains owned even though ordinary result processing does not complete
- **AND** the cancelled command is not automatically resubmitted solely because its response is absent

#### Scenario: Cleanup completes after its operation is superseded

- **WHEN** owned verifier cleanup confirms quiescence or retirement after the execution generation or operation has changed
- **THEN** the controller can reconcile the exact retained resource's cleanup evidence against fresh state without granting the old operation authority to accept command results
- **AND** it preserves independently committed execution fields and refuses a cleanup update if that resource identity no longer matches

#### Scenario: Shutdown interrupts verification

- **WHEN** the controller shuts down during isolated verification
- **THEN** its cleanup obligation and exact actor identity remain recoverable after restart, including when external stop confirmation is unavailable

#### Scenario: Cleanup fails independently of a command failure

- **WHEN** a verifier command fails and stopping or retiring its actor also fails
- **THEN** retained evidence distinguishes the command failure from unresolved actor cleanup and exposes the clearing action
- **AND** neither failure erases the other's evidence or implies a successful verification receipt

#### Scenario: Writer is paused independently

- **WHEN** a writer's native session is paused while verifier resource cleanup is reconciled
- **THEN** verifier cleanup does not cancel that writer's queued input, interrupt its preserved native continuation or change its retained prompt identity

### Requirement: Verifier recovery resolves earlier custody before replacement

Before replacing retained verifier evidence, recovery SHALL inspect and resolve every earlier unresolved verifier for the execution, including one from a previous operation or control generation. Recovery MUST preserve command uncertainty and exact actor identity. Missing or conflicting external identity SHALL prevent unsafe replacement or deletion; a changed operation identity alone MUST NOT erase resource custody.

#### Scenario: New operation follows interrupted verification

- **WHEN** an execution starts an authorized new operation while its previous verifier has no confirmed cleanup
- **THEN** the earlier actor is reconciled before its evidence can be replaced by a new verifier
- **AND** an unresolved earlier actor remains visible with a bounded recovery action

#### Scenario: Retirement succeeds but its receipt is lost

- **WHEN** a verifier's owned retirement completed externally but its acknowledgement or retained receipt was lost
- **THEN** recovery reconciles the same actor identity and records only the confirmed outcome without inventing a replacement identity

#### Scenario: Actor name now denotes another actor

- **WHEN** recovery finds that the retained verifier name belongs to a different actor identity
- **THEN** it refuses to stop or delete the replacement and reports an identity conflict with the original custody evidence intact

#### Scenario: Service restarts with uncertain command admission

- **WHEN** a retained verifier command has no conclusive result after restart
- **THEN** recovery observes its existing evidence or reports unresolved execution instead of replaying the command under a fresh identity

### Requirement: Verifier command completion includes bounded process cleanup

A verifier command SHALL distinguish leader exit from output-pipe closure. After leader exit it SHALL stop its owned process group and drain bounded output within a finite cleanup deadline before confirming the result. Inherited pipes MUST NOT turn a timely successful leader exit into a command timeout. Genuine command deadline, overflow and content-mutation evidence MUST remain distinct.

#### Scenario: Successful leader leaves a child holding output pipes

- **WHEN** a verifier command exits successfully before its execution deadline while a child in its owned process group still holds stdout or stderr
- **THEN** the verifier stops the owned child, drains output within its cleanup deadline and confirms the successful leader exit without a false command-timeout flag
- **AND** the result is not released while owned process-group cleanup remains unconfirmed

#### Scenario: Leader exceeds the execution deadline

- **WHEN** the command leader is still running when its configured execution deadline expires
- **THEN** the verifier stops its owned process group and records a genuine command timeout after confirmed cleanup

#### Scenario: Command fails or exceeds its output budget

- **WHEN** a command exits nonzero or exceeds its configured output budget
- **THEN** the result retains that failure or overflow classification and bounded diagnostic output after process cleanup
- **AND** the existing candidate-mutation check still applies before a confirmed result is accepted

### Requirement: Unconfirmed command cleanup retains uncertainty

If verifier process cleanup or bounded pipe closure cannot be confirmed, the command SHALL remain explicitly uncertain rather than producing a completed result with invented cleanup or mutation evidence. The controller SHALL preserve verifier custody and refuse subsequent commands or a replacement verifier until the existing actor-cleanup protocol resolves that custody. Resource cleanup alone MUST NOT grant check success.

#### Scenario: Output pipes remain open after owned group termination

- **WHEN** a descendant outside the owned process group or another unresolved handle prevents output-pipe closure beyond the cleanup deadline
- **THEN** the command reports or retains explicit uncertainty and does not wait indefinitely or return a confirmed ordinary result
- **AND** the controller resolves the exact verifier actor's cleanup before allowing another command or replacement

#### Scenario: Group termination fails

- **WHEN** a process-group termination attempt fails without confirmation that the owned group is gone
- **THEN** cleanup uncertainty remains distinguishable from a completed command failure and the retained command is not automatically replayed

#### Scenario: Controller restarts after unconfirmed cleanup

- **WHEN** the controller restarts with a retained uncertain command and unresolved verifier custody
- **THEN** recovery preserves the original command and actor identities and resolves custody before replacement without accepting absent command evidence as success

#### Scenario: Worker pause is independent of verifier cleanup

- **WHEN** verifier cleanup is reconciled while the issue writer is paused
- **THEN** cleanup does not alter the writer's retained prompt, cancel its preserved continuation or implicitly resume it

### Requirement: Cancellation preserves admitted external work

Cancellation SHALL reach owned local waits, requests and processes where supported. Ending a caller's wait MUST NOT prove an admitted external mutation or verifier command stopped. Its original identity and uncertainty SHALL remain retained until authoritative completion or stop evidence permits release or retry.

#### Scenario: Caller leaves after verifier admission

- **WHEN** a caller disconnects after a verifier command's intent is retained
- **THEN** the command remains owned by its application and a later read observes that same command's running, completed or uncertain state without executing it again

#### Scenario: Shutdown cannot confirm process termination

- **WHEN** shutdown requests termination but cannot confirm the owned process group and pipes have stopped
- **THEN** the outcome remains explicitly unresolved and ownership is not reported safely released for a conflicting writer

#### Scenario: A late result belongs to an old generation

- **WHEN** canceled work finishes after its execution generation changes
- **THEN** the result cannot authorize advancement or replace the new generation's evidence

### Requirement: Worker replies remain durable across waiter lifetimes

A worker request's stored identity and reply SHALL remain authoritative independently of live notification waiters. Canceling one wait SHALL release only its local notification resources. Duplicate delivery, missed notification or restart MUST NOT lose a retained reply, execute another command or rebind the request to different content.

#### Scenario: One reply waiter is canceled

- **WHEN** two waits concern the same retained request and one is canceled
- **THEN** the remaining eligible waiter can receive its retained answer and the canceled waiter leaves no listener behind

#### Scenario: A reply notification is missed

- **WHEN** a reply is committed while its receiver is disconnected or the process restarts
- **THEN** rereading the original request retrieves the committed reply without relying on the lost notification

### Requirement: Storage adapter replacement preserves atomicity

Changing a storage adapter SHALL preserve the supported on-disk format, ownership checks, transactional source linking, committed revisions and cross-process claim exclusion. No external wait SHALL enter the synchronous atomic change. Cancellation or failure SHALL leave a fully committed result or a rollback with the original recovery identity.

#### Scenario: Source linking fails during work creation

- **WHEN** a transaction creates work but cannot retain its required source link
- **THEN** both changes roll back and same-request retry cannot produce an orphan or a second issue

#### Scenario: Independent controllers claim one issue

- **WHEN** separate processes attempt to claim the same available issue through the selected adapter
- **THEN** at most one claim succeeds and the other observes the existing ownership without overwriting it

#### Scenario: Adapter acquisition is interrupted

- **WHEN** acquisition or transaction setup is interrupted before a complete usable connection is returned
- **THEN** opened resources are released and existing database bytes and committed evidence remain readable

### Requirement: Credential renewal retains ownership until subprocess termination

On supported POSIX hosts, cancellation or timeout of credential issuer work SHALL terminate and await its owned process group and pipe holders before renewal settles or releases its lock. Graceful termination SHALL have bounded escalation. While the controller remains alive, unconfirmed termination MUST NOT count as completed cleanup or permit a competing issuer under the same renewal ownership.

#### Scenario: An issuer ignores graceful termination

- **WHEN** renewal is canceled while an owned issuer process ignores graceful termination
- **THEN** termination escalates and renewal settles only after its owned process work has stopped and its pipes are released

#### Scenario: Another renewal competes during cancellation

- **WHEN** a second controller attempts renewal while the canceled first renewal is still cleaning up live issuer work
- **THEN** the second issuer cannot begin until the first has confirmed termination and released its renewal lock

#### Scenario: A descendant holds an issuer pipe

- **WHEN** the issuer's direct child exits but an owned same-group descendant remains alive or retains an output pipe during cancellation
- **THEN** direct-child exit alone does not count as complete cleanup and renewal retains ownership until the descendant and pipe are released

#### Scenario: Cancellation precedes credential publication

- **WHEN** cancellation occurs during issuer work before a candidate is published
- **THEN** cleanup preserves the committed private credential generation and cancellation remains distinguishable from successful renewal

#### Scenario: Termination cannot be confirmed

- **WHEN** process termination or pipe cleanup cannot be confirmed
- **THEN** the system exposes bounded safe uncertainty without claiming stopped work or admitting an overlapping issuer while live work remains

### Requirement: Private issuer command handling survives lifecycle cleanup

Private issuer commands SHALL retain supported stdin, binary output and output-limit behavior during normal execution and cleanup. Public failures MUST NOT disclose submitted credentials, command environments or private response bodies. Cleanup failures SHALL remain distinguishable from confirmed successful termination.

#### Scenario: Private command succeeds

- **WHEN** a supported issuer command consumes private stdin and produces bounded binary output
- **THEN** its caller receives the original successful output after the owned process completes

#### Scenario: Cancellation or output overflow fails a private command

- **WHEN** cancellation, timeout or excessive output stops a private issuer command
- **THEN** the command follows the same owned cleanup ordering and reports only its bounded safe failure classification

### Requirement: Deliver a required plan decision at the checkpoint

For every captured policy requiring plan or scope approval, the controller SHALL deliver a native decision for the validated revision to the retained Supervisor session as part of entering or reconciling the gate. If delivery is pending or unavailable, work SHALL remain held and expose the delivery owner and recovery action.

#### Scenario: Service stops between retention and delivery

- **WHEN** a validated plan enters its required gate and the service stops before the native form is observed
- **THEN** reconciliation resumes the same form identity for that revision, including after loss of a successful creation response
- **AND** the operator is asked to act once that form is answerable, without having to prompt Abra to create it

#### Scenario: Policy permits automatic progression

- **WHEN** the accepted policy permits work to continue without a human plan decision
- **THEN** planning advances through its existing prerequisite checks without raising a human approval item

### Requirement: Make each checkpoint response deliberate

The workspace SHALL offer explicit approval and request-changes actions for the bound plan revision or merge head. A revision request SHALL durably associate the person's feedback with that target, hold dependent work and enter the applicable correction or replan path. Only affirmative authorization for the current target may satisfy the gate.

#### Scenario: Read and dismiss an approval

- **WHEN** the person opens, inspects or dismisses the decision without choosing an action
- **THEN** no approval, rejection or feedback is recorded, including for a pending legacy boolean form

#### Scenario: Submit feedback while the response is lost or the revision changes

- **WHEN** the person requests changes and retries after losing the response
- **THEN** the original decision and feedback are recoverable once for that target, and any replacement requiring approval receives a fresh binding
- **AND** a first submission against an already superseded binding cannot affect the replacement

#### Scenario: Approve the proposed merge

- **WHEN** the authorized person explicitly approves the current head after inspecting its evidence
- **THEN** the controller records authorization for that head and rechecks the applicable delivery gates before merge, and the workspace reports delivery only on confirming evidence

### Requirement: Guard concurrent pause, retry, attention and inbox state transitions

Pause stop-confirmation SHALL verify the paused control generation before clearing active worker state. Retry instructions SHALL be persisted across all resumable worker phases. Attention retries SHALL acquire the per-execution attention lock, Memos saves SHALL retry uncreated reservations after verified absence, concurrent GitHub inbox refreshes SHALL serialize fiber registration atomically, and project identity updates MUST NOT overwrite global project verification commands.

#### Scenario: Pause races with resume

- **WHEN** an execution is paused, confirmed stopped and resumed before a delayed pause confirmation acquires quiescence
- **THEN** the stale pause confirmation observes the advanced control generation and does not clear active state on the resumed execution

#### Scenario: Operator retries a failed worker phase with instructions

- **WHEN** an operator issues a retry with instructions for an execution in exploring, planning, applying or researching
- **THEN** the retry persists those instructions for the resumed worker turn rather than discarding them

#### Scenario: Attention retry overlaps background scan

- **WHEN** an explicit attention retry runs concurrently with a background attention scan for the same execution
- **THEN** per-execution locking serializes dispatch so at most one attention prompt is admitted

#### Scenario: Memos create fails transiently before verification

- **WHEN** a Memos save reserves a request key, fails transiently during creation and is retried after verified 404 absence
- **THEN** the retry re-attempts creation under the same idempotent memo identity instead of permanently wedging the request key

#### Scenario: Provision persists a discovered project identifier

- **WHEN** provisioning writes a newly discovered native project identifier for a repository whose execution captured older verification commands
- **THEN** only the project identifier is updated on the global project record and current repository verification configuration remains intact

### Requirement: Choose verification continuation from current evidence and trigger

The controller SHALL preserve the verification stage and its wait or failure reason in making a continuation decision. Retry, explicit checkpoint and background reconciliation SHALL retain their distinct authority. Superseded evidence cannot advance work.

#### Scenario: In-scope review failure awaits explicit retry

- **WHEN** an owned execution is blocked after failed in-scope Review, automatic correction is disabled and the monitor rechecks it
- **THEN** it stays blocked. Explicit Retry returns it to Apply with the findings and invalidates previous verification and Review receipts.

#### Scenario: Review omitted specification evidence

- **WHEN** full-spec Review otherwise passed and the operator retries a verification failure for incomplete specification evidence
- **THEN** fresh checks and independent Review are required, with no new Apply turn solely for the omission.

#### Scenario: Scope remains disputed

- **WHEN** the current generation has an open Review scope decision and Retry is requested
- **THEN** the existing decision remains open and the controller refuses a replacement Apply turn.

#### Scenario: Stopping and late completion overlap

- **WHEN** stop is requested but unconfirmed, or a completion arrives for a superseded generation
- **THEN** continuation cannot replace the still-owned worker or advance from the stale result.

#### Scenario: The assigned session was suspended

- **WHEN** a confirmed suspension retains its current session, prompt and resume stage and the operator resumes
- **THEN** the controller reacquires capacity before continuing that assignment and preserves its approvals.

#### Scenario: Admission outcome is uncertain

- **WHEN** an explicit checkpoint sees an uncertain worker admission
- **THEN** it observes without replaying the prompt. Recovery can reconcile the recorded identity and cannot substitute a new instruction.

### Requirement: Observe one local commit for issue and execution changes

A change to claim, block, resume or close an issue together with its execution checkpoint SHALL be atomic with its graph history. Independent controllers SHALL reject stale ownership and preserve concurrent reports. External requests retain their own intents and postcondition checks.

#### Scenario: Claim interrupted

- **WHEN** a process terminates before or after changing an eligible open issue into a claimed provisioning execution
- **THEN** another process sees either the prior unclaimed state (possibly with a visible counted reservation) or the new matching issue owner and provisioning checkpoint. Retrying records the claim once.

#### Scenario: Block, resume or close interrupted

- **WHEN** a process terminates on either side of one of these commits
- **THEN** after reopen the issue status, matching checkpoint and history agree. Closure requires confirmed delivery or accepted research and required cleanup.

#### Scenario: A competing writer wins

- **WHEN** a worker report or stop commits between observation and a stale completion
- **THEN** the stale write is refused or safely rebased on current evidence, preserving the stop and report.

#### Scenario: Fresh startup overlaps an older controller

- **WHEN** a proposed fresh installation shares active, incompatible or ambiguous state with an older controller
- **THEN** startup refuses before writing, starting monitors or issuing external commands. A disjoint fresh installation opens normally.
