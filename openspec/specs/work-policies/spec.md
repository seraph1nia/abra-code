# work-policies Specification

## Purpose

Let users request research, bounded changes or full specification work through one work graph while retaining the evidence appropriate to each outcome.

## Requirements

### Requirement: Select and retain a workflow explicitly

Intake SHALL accept full-openspec, research-only and lightweight-fix, using the configured default when omitted and retaining full-openspec as the shipped default. Request identity SHALL include the selected policy and scope. Existing executions MUST retain their policy through restart and retry; no automatic downgrade or in-place research-to-shipping conversion is permitted.

#### Scenario: Existing request is retried with a different policy

- **WHEN** a caller reuses a request ID with a changed workflow or scope
- **THEN** creation rejects the rebinding without modifying the original issue

#### Scenario: Default workflow remains full OpenSpec

- **WHEN** no policy is supplied and configuration has not changed the default
- **THEN** the issue executes the full-openspec workflow

### Requirement: Full specification work retains its gates

Full-openspec SHALL retain repository-local OpenSpec planning and task authority, strict validation, configured plan approval, independent review, verification, archive, delivery authorization and preservation before cleanup. A worker completion statement MUST NOT substitute for any gate.

#### Scenario: Tasks remain unfinished

- **WHEN** Apply reports success but real OpenSpec implementation tasks remain incomplete
- **THEN** the controller refuses delivery and retains the unfinished task evidence

### Requirement: Full specification work refreshes OpenSpec instructions

Before creating a full-openspec change or launching Explore, the controller SHALL run `openspec update` in the owned worktree. It SHALL retain successful completion and generated changes as a preparation commit separately from the fetched base, reusing it after retries or restarts. Explore MUST remain limited to its assigned change. Research-only and lightweight-fix MUST NOT require this step.

#### Scenario: Instructions need updating

- **WHEN** a full-openspec execution starts with outdated generated instructions
- **THEN** the controller refreshes them before Explore, retains their preparation commit and preserves the original fetched base
- **AND** controller-generated changes do not count as Explore source edits

#### Scenario: Refresh fails before worker admission

- **WHEN** the update command fails during provisioning
- **THEN** no worker launches and the execution retains its worktree and provisioning recovery checkpoint
- **AND** a partial update remains preserved and cannot be silently committed on retry

#### Scenario: Provisioning retries after a successful refresh

- **WHEN** refresh succeeded but later provisioning was interrupted or failed
- **THEN** retry reuses the retained refresh baseline without updating instructions again

### Requirement: Research produces an independently retained report

Research-only SHALL record the question, scope, acceptance criteria and approval policy before launch. The worker MAY use in-scope shell commands in its assigned sandbox under its captured permissions. Source-changing experiments MUST use separate scratch copies. Completion SHALL require an unchanged assigned checkout and a retained report bound to the issue, base and worker, with findings, evidence and limitations.

#### Scenario: Report remains after cleanup and restart

- **WHEN** research completes, its worktree retires and the service restarts
- **THEN** the ticket still exposes the retained report and its base/evidence identity without a code-delivery PR or OpenSpec implementation tasks

#### Scenario: Research repository lacks OpenSpec

- **WHEN** an explicitly selected research task targets a registered repository without OpenSpec setup
- **THEN** it can run without initializing OpenSpec or requiring code-verification commands

#### Scenario: Worker attempts source mutation

- **WHEN** a research worker attempts a native repository write or a management operation
- **THEN** native tool policy rejects it and the worker retains read-only native repository editing permissions and gains no authority to provision the host or write to an external system

#### Scenario: Research uses browser evidence

- **WHEN** a research worker uses agent-browser to inspect an in-scope website and capture a screenshot
- **THEN** it can use the native shell tool and assigned screenshot directory. Scratch images become durable evidence only when separately preserved
- **AND** its retained report describes the observed evidence and any scratch-file availability limits without modifying repository source

#### Scenario: Native research outcome succeeds without a report

- **WHEN** a research worker becomes successful or idle without a retained valid report
- **THEN** the issue does not close and its resources remain available for inspection

#### Scenario: Research runs ordinary investigation commands

- **WHEN** Research uses Git history, a diagnostic script or a temporary experiment in a separate scratch copy for its accepted question
- **THEN** its captured shell policy permits in-scope investigation and documented local dependency setup, subject to authored denials. Ignored dependency caches may remain
- **AND** the report remains an independently retained research outcome without new implementation or repository-check prerequisites

#### Scenario: Shell experiment contaminates assigned source

- **WHEN** Research changes actor HEAD, a tracked file, staged content or an unignored file in its assigned checkout before submitting a new report, or the controller cannot validate the checkout
- **THEN** report acceptance is refused and the modified files remain available for deliberate repair
- **AND** restoring the assigned source and submitting a new report call under current authority can satisfy the original contract without creating implementation work

#### Scenario: Report retry follows a lost accepted acknowledgement

- **WHEN** a previously accepted report is retried with its original identity after acknowledgement loss or actor retirement
- **THEN** its retained result is returned through the existing identity rules without requiring a new actor observation or republishing the report

#### Scenario: Research index differs while working bytes match the base

- **WHEN** Research modifies a tracked file, stages the change, then restores only its working bytes to the retained base without updating the index
- **THEN** a new report is refused even though HEAD and the working-file tree match the retained base

### Requirement: Lightweight changes use a short approved scope

Lightweight-fix SHALL capture a concise goal, acceptance criteria and constraints without requiring a full OpenSpec artifact package. It SHALL honor configured scope approval and retain verification, independent review, exact-content delivery authorization and safe retirement. Missing scope or acceptance criteria MUST be resolved before Apply starts.

#### Scenario: Lightweight fix uses no OpenSpec setup

- **WHEN** a registered repository has configured verification and an explicitly selected lightweight fix with accepted scope
- **THEN** Apply can start without generating or archiving full OpenSpec planning artifacts

#### Scenario: Scope changes during implementation

- **WHEN** the lightweight implementation requires materially different acceptance criteria or constraints
- **THEN** the controller invalidates the scope receipt and requires the configured replanning authorization

### Requirement: Research handoff creates linked implementation work

A user-authorized research follow-on SHALL create a new implementation issue with its own policy and request identity, referencing the completed report and depending on the research issue. The original report and research history MUST remain unchanged. Successful research MUST NOT automatically authorize implementation.

#### Scenario: Authorized follow-on work

- **WHEN** the user requests implementation based on a completed research report
- **THEN** intake creates linked full-openspec or lightweight-fix work with the report reference and independently enforced gates

#### Scenario: Research only recommends implementation

- **WHEN** a report recommends a change but no implementation was requested
- **THEN** the system retains the recommendation without launching coding work

### Requirement: Offer compact OpenSpec planning without changing execution authority

Full-openspec SHALL support a repository-owned compact schema with proposal, behavioral spec deltas and tracked tasks, without a mandatory design document. This repository SHALL use it for new changes by default while retaining detailed planning as a selectable schema. Schema selection MUST NOT change workflow policy, worker permissions, checks, independent Review, archival, merge authorization or safe retirement.

#### Scenario: Bounded behavioral change uses the repository default

- **WHEN** a new full-openspec change in this repository uses the compact default
- **THEN** planning produces a concise proposal, the affected behavioral spec deltas and verifiable tasks without requiring a separate design document
- **AND** implementation remains gated by controller validation and the captured approval policy

#### Scenario: Consequential work needs detailed planning

- **WHEN** Abra prepares work involving lifecycle authorization, persisted contracts, native integrations, migrations or deletion policy
- **THEN** its project-owned guidance directs it to select detailed planning and explicitly require human plan approval before admission
- **AND** uncertainty about scope is resolved through the existing decision route rather than silently treating the work as routine

#### Scenario: A schema adds a planning prerequisite

- **WHEN** a valid repository-owned schema introduces an additional artifact required for implementation
- **THEN** the existing OpenSpec instruction and readiness surfaces expose that prerequisite without adding another execution engine or task store

### Requirement: Preserve OpenSpec planning choices in work request identity

Full-openspec intake SHALL accept an optional schema selection and an optional one-way requirement for human plan approval. Single and batch requests SHALL retain these choices in normalized identity and persisted issues. Reusing a request with changed choices MUST be rejected. Other workflow policies MUST reject these OpenSpec-specific choices. Omission SHALL preserve existing intake behavior.

#### Scenario: Single request is retried with a different schema

- **WHEN** a caller reuses a request ID with a different explicit OpenSpec schema
- **THEN** intake rejects the rebinding and preserves the original issue

#### Scenario: Batch request loses its response

- **WHEN** a batch containing explicit schema and human-plan requirements is retried with the same keyed definitions after restart
- **THEN** it returns the original issue mapping and retained planning choices without creating duplicate work

#### Scenario: A batch changes a required approval

- **WHEN** a caller retries a retained batch after removing a task's explicit human-plan requirement
- **THEN** the whole retry is refused as changed input without modifying any original issue

#### Scenario: Research attempts to select a coding schema

- **WHEN** research-only or lightweight-fix intake includes an OpenSpec schema or the new OpenSpec-specific approval requirement
- **THEN** intake rejects the incompatible choice without starting work or silently changing workflow policy

### Requirement: Bind new executions to their actual OpenSpec schema

Before admitting Explore, new full-openspec executions SHALL resolve an explicit schema or the owned worktree's default, retain its name, source and content identity, and confirm the change reports that schema. Later admissions and checkpoints MUST reject schema drift or unavailable inputs without fallback. Configuration edits MUST NOT reinterpret retained work; legacy records SHALL remain readable without fabricated historical schema provenance.

#### Scenario: Explicit schema exists only in the target repository

- **WHEN** a task selects a valid schema committed in its fetched target repository but absent from the central installation
- **THEN** provisioning resolves it in the owned worktree and creates the change with that schema

#### Scenario: Selected schema is unavailable

- **WHEN** an explicit schema cannot be resolved at the owned worker location
- **THEN** no Explore prompt is admitted and the retained execution identifies the missing schema and clearing action
- **AND** provisioning does not substitute the repository default

#### Scenario: Default changes after the execution was bound

- **WHEN** the project default changes after a new execution has captured its schema
- **THEN** its later admissions, restart recovery and correction revisions retain that schema selection

#### Scenario: Schema instructions change during execution

- **WHEN** a retained schema definition or one of its referenced templates no longer matches the captured content identity
- **THEN** dependent admission or advancement blocks with the original evidence preserved rather than using the changed workflow

#### Scenario: An execution predates schema capture

- **WHEN** status reads a historical execution without the new schema provenance
- **THEN** it preserves that record and its existing authority, reports unavailable original provenance and does not invent a past content identity

### Requirement: Honor native planning prerequisites and intentional omissions

Planning readiness SHALL require strict OpenSpec validation, real tracked tasks and every transitive implementation prerequisite reported by OpenSpec to be done or explicitly skipped. A native skip SHALL satisfy that prerequisite without requiring its files. Missing artifacts, task counts or local guesswork MUST NOT create a skip. Artifacts outside the implementation prerequisite closure MUST NOT become additional approval gates.

#### Scenario: Existing specifications remain correct

- **WHEN** a compact change validly declares skip_specs because it changes no specification-level behavior
- **THEN** proposal and tasks can make planning ready with the specification artifact reported as skipped and no delta files created
- **AND** Apply and independent Review use the retained contract and disclose the intentional omission

#### Scenario: Skipped specifications also contain delta files

- **WHEN** a change declares skip_specs but also contains conflicting specification files
- **THEN** strict validation blocks planning and no automatic handoff occurs

#### Scenario: A task file exists before its prerequisites

- **WHEN** the tracked task artifact exists but a required proposal or specification dependency is missing
- **THEN** planning remains blocked even if the task artifact itself reports done

#### Scenario: Schema declares an unrelated planning artifact

- **WHEN** an artifact is outside the transitive implementation prerequisite closure
- **THEN** its absence alone does not block Apply and does not authorize its creation

#### Scenario: Implementation reports success with unfinished tasks

- **WHEN** an Apply session succeeds but native tracked task progress still has remaining work
- **THEN** verification and delivery remain blocked regardless of schema size or automatic supervision

### Requirement: Allow an issue to strengthen its human plan checkpoint

An explicit per-issue human-plan requirement SHALL take precedence over a repository or quality-profile result that permits automatic continuation. It MUST NOT waive another required gate. Effective plan policy and provenance SHALL be captured before worker admission and retained through restart, replan and correction. The new task option MUST NOT grant standing authority, bypass a native human form or alter merge policy.

#### Scenario: Sensitive task runs in a repository permitting routine continuation

- **WHEN** the repository permits automatic plan continuation but an issue explicitly requires human plan approval
- **THEN** validated planning waits for its matching native human form before Apply
- **AND** neither Abra's prose nor a worker question answer satisfies that checkpoint

#### Scenario: Compact schema has no standing approval policy

- **WHEN** an issue selects the compact schema while its captured policy requires plan approval
- **THEN** the human checkpoint remains required

#### Scenario: A repository override conflicts with a profile label

- **WHEN** a task explicitly requires human plan approval and the resolved quality policy otherwise disables that approval
- **THEN** the explicit requirement wins and status exposes the effective requirement rather than inferring authority from the profile name

#### Scenario: Operator changes configuration during a pending checkpoint

- **WHEN** repository configuration disables plan approval after an execution captured a required checkpoint
- **THEN** that execution continues to require its original human form after restart

### Requirement: Continue routine full-spec work within retained authority

When captured policy permits automatic plan continuation, the controller SHALL advance validated planning into Apply and retain checks, independent Review and archival. Automatic corrections SHALL use existing configured finite budgets and scope rules; ambiguity, repeated findings, exhaustion and pauses MUST retain their current stopping behavior. Compact planning MUST NOT enable automation, repairs or merge authority merely by being selected.

#### Scenario: Routine issue completes without a planning interruption

- **WHEN** an explicitly authorized routine full-openspec issue has a valid compact plan and captured policy permits automatic continuation
- **THEN** Apply, checks and independent Review can proceed without a plan form or another user advance request
- **AND** a required human merge form remains pending before merge

#### Scenario: An in-scope defect is repairable

- **WHEN** an automatic posture and retained nonzero repair budget permit a new in-scope correction
- **THEN** the controller uses its existing correction route, reruns checks and independent Review and consumes the same durable budget

#### Scenario: Defect requires a changed behavioral contract

- **WHEN** Review or repair identifies changed requirements or unresolved conflicting expectations
- **THEN** the existing scope decision and replanning route blocks dependent work without rewriting accepted requirements or granting a new approval

#### Scenario: Repeated failure or exhausted budget is observed

- **WHEN** an unresolved finding repeats or the captured repair allowance is exhausted
- **THEN** the execution retains its findings and next decision instead of starting another automatic correction

#### Scenario: Manual posture or pause is active

- **WHEN** routine work is paused or the configured manual posture disallows automatic repair
- **THEN** compact schema selection does not resume it or admit an otherwise prohibited repair

### Requirement: Explain planning policy through existing observations

Existing work status and worker diagnostics SHALL expose the selected schema, available schema provenance, effective plan-approval requirement and its source, and consumed or remaining correction allowance. Observations MUST distinguish unavailable historical evidence from current configuration and MUST NOT create approval, repair or resume authority. Routine successful transitions MUST NOT require extra model turns or a new report artifact.

#### Scenario: Operator inspects an automatic routine issue

- **WHEN** status is read for a new compact execution with standing plan authority
- **THEN** it explains the retained schema and why a plan form is unnecessary while independently reporting merge, delivery, cleanup and closure

#### Scenario: Operator inspects a sensitive issue

- **WHEN** diagnostics is read for an issue carrying the explicit human-plan requirement
- **THEN** it identifies that task requirement as the effective source and preserves the pending form

### Requirement: Select independent proposal review at intake

For new full-spec work, Abra SHALL retain the Supervisor's selection of consequential proposals and honor an explicit user request for review at intake. Selection SHALL survive restart and remain independent of schema choice and human plan approval.

#### Scenario: User requests review on a normally automatic change

- **WHEN** a user requests review for full-spec work with optional plan approval
- **THEN** the selected execution waits for the proposal review outcome before Apply
- **AND** unselected or historical executions acquire no new review obligation

### Requirement: Obtain a fresh reading of an exact proposal

The controller SHALL admit an independent read-only reviewer for the selected plan revision before Apply. Its task-specific input SHALL be the exact written proposal and the review question. The reviewer SHALL explain the goal, boundaries and observable success from the proposal alone, then may inspect cited project evidence. Its retained report SHALL identify its source, its reading, and any material findings, evidence and decisions needed.

#### Scenario: Reader finds an assumption absent from the draft

- **WHEN** a rationale exists only in the author's conversation
- **THEN** the fresh session receives neither that conversation nor author summaries, earlier reviews or task-specific memory
- **AND** it can record the gap and cite a contradictory scenario without editing repository files or advancing work

#### Scenario: No material finding

- **WHEN** a current reviewer returns its reading with zero material findings
- **THEN** review completes for that revision and the existing plan policy determines the next step

#### Scenario: Findings have different owners

- **WHEN** a current report identifies both editorial feedback and an unresolved product decision
- **THEN** the planner receives the feedback and the human decision goes through the existing decision flow before Apply
- **AND** a changed plan goes through its configured approval and fresh review

### Requirement: Recover proposal review by revision

An unavailable selected review SHALL leave Apply pending until retry succeeds or a human explicitly continues for the current revision. Continue SHALL settle only the unavailable review. The controller SHALL preserve all other outstanding decisions, approval requirements and post-implementation checks.

#### Scenario: Restart after uncertain dispatch or report submission

- **WHEN** the controller resumes an uncertain attempt for the same revision
- **THEN** it reconciles retained admission and report evidence without duplicating the reviewer, findings, or decisions

#### Scenario: Retry or continue when review is unavailable

- **WHEN** a human retries the current unavailable review
- **THEN** the reviewer can run again and the change remains pending until it returns or the human explicitly continues
- **WHEN** the human explicitly continues
- **THEN** the recorded outcome identifies the revision and the human choice, and normal plan-approval policy still applies

#### Scenario: Superseded result or decision

- **WHEN** a result or continue request for plan A arrives after plan B supersedes it
- **THEN** it cannot satisfy review or authorize Apply for B, which has its own review

#### Scenario: Only the task checklist changed

- **WHEN** the execution's accepted planning inputs change the whole-plan fingerprint even though the proposal text is identical
- **THEN** the new plan requires fresh review, while a restart or generation rotation with the same fingerprint reuses the completed review and validates actions against current authority

### Requirement: Research publication preserves immutable bytes and receipt identity

Research publication SHALL exclusively install bounded report bytes at the retained owned destination and verify their digest and size before committing its receipt. Retry or restart SHALL reconcile matching bytes under the original identity. Conflicting, escaping, oversized or non-regular files MUST be refused without replacing them or granting research acceptance. Existing scope, base, worker and generation checks SHALL remain authoritative.

#### Scenario: Publication completes before its receipt is retained

- **WHEN** retained research input identifies an already published matching Markdown file but the receipt commit was interrupted
- **THEN** recovery verifies the original bytes and destination and retains the original receipt identity without recapturing findings or replacing the file

#### Scenario: Supported retained input has no destination yet

- **WHEN** a supported retained research publication intent has valid original content, digest, size and destination and no published file
- **THEN** recovery publishes those exact bytes at that destination under the original report identity

#### Scenario: Conflicting bytes occupy the destination

- **WHEN** different bytes occupy the owned report destination before or during publication
- **THEN** publication refuses the conflict, preserves those bytes and cannot commit a receipt claiming the intended report was published

#### Scenario: Publication authority changes after bytes are installed

- **WHEN** report bytes are installed but the execution, research assignment, scope or generation no longer authorizes the receipt commit
- **THEN** the superseded attempt gains no valid acceptance receipt and retained files or staging remain preserved for guarded inspection or recovery

#### Scenario: Report input or location is unsafe

- **WHEN** retained publication identity names another destination, a path traverses a symlink, the destination is not a regular file, or Markdown exceeds the existing 64 KiB bound
- **THEN** publication or reading fails with its classified bounded diagnostic and preserves unrelated files and prior valid receipts

#### Scenario: Existing research report is reopened after upgrade

- **WHEN** a supported pre-change research receipt is read after the implementation is updated
- **THEN** its original path, content digest, byte count and research bindings retain their meaning without rewriting the report or requiring a new publication identity

### Requirement: Apply preparation is consistent across entry and recovery

Initial Apply entry, restart recovery of an authorized Apply phase and retry after capacity waiting SHALL enforce the same applicable schema, planning readiness, approved-content and configured approval checks before a fresh worker turn. Full-spec and lightweight policies SHALL retain their different prerequisites. Preparation MUST NOT itself grant phase, scope or correction authority.

#### Scenario: Approved content changes before an Apply entry path

- **WHEN** planning content no longer matches its retained approval target before initial entry, authorized-phase recovery or capacity retry
- **THEN** every path refuses new Apply prompt admission and requires the applicable current planning and configured authorization evidence

#### Scenario: Captured schema changes during a capacity wait

- **WHEN** a full-spec execution gains capacity after its captured schema definition or resolution inputs have changed
- **THEN** it reports the schema conflict before new prompt submission and preserves its retained claim and recovery identities

#### Scenario: Required plan approval is missing or rejected

- **WHEN** an otherwise prepared Apply execution lacks its configured current plan approval or that approval was rejected
- **THEN** initial entry, phase recovery and capacity retry all preserve the approval gate without submitting a new Apply prompt

#### Scenario: Lightweight work has no OpenSpec setup

- **WHEN** lightweight work has its approved short scope and satisfies its captured execution policy
- **THEN** Apply preparation retains that scope contract without requiring full-spec artifacts or initializing OpenSpec

### Requirement: Shared preparation preserves distinct continuation authority

Apply preparation SHALL preserve the existing distinction between new turn authorization, recovery of uncertain native admission, paused continuation and separately authorized correction. An existing admitted prompt MUST be reconciled under its original identity. Research and synchronization routes SHALL retain their own next action instead of becoming fresh Apply admission.

#### Scenario: Native admission succeeded before response loss

- **WHEN** recovery discovers that the retained worker prompt was already admitted
- **THEN** it observes that prompt under its original session and identity without submitting a replacement because preparation was retried

#### Scenario: Paused native execution resumes

- **WHEN** an explicitly authorized resume continues a suspended worker prompt
- **THEN** the original session and prompt continue under the existing capacity and control gates rather than being replaced by a new Apply turn

#### Scenario: Correction requires a new turn

- **WHEN** current policy separately authorizes an in-scope correction after failed verification or Review
- **THEN** preparation enforces the applicable approved content while preserving the correction's own authorization, budget and fresh prompt identity

#### Scenario: Synchronization or research selects another next action

- **WHEN** the controller selects synchronization verification or research continuation under its existing policy
- **THEN** shared preparation preserves that selected action without admitting an additional Apply worker

### Requirement: Actor plans are validated from retained Git content

The controller SHALL validate an actor's planning delta against its retained source and submitted Git content without requiring a controller working tree. Validation MUST preserve the assigned change boundary, regular-file rules, captured schema identity and approval fingerprint. A valid plan MUST NOT fail solely because its retained repository is bare.

#### Scenario: Valid actor plan is retained in a bare repository

- **WHEN** Explore changes only permitted regular planning artifacts and their before/after trees are retained in the controller's bare repository
- **THEN** plan validation and configured approval can proceed without artifact directories on the controller filesystem
- **AND** approval still identifies the exact retained plan rather than authorizing different content

#### Scenario: Submitted tree exceeds the planning boundary

- **WHEN** an actor's planning delta changes repository source, another change, a protected control path, or a disallowed file mode
- **THEN** validation refuses that delta and preserves its source evidence without admitting Apply

#### Scenario: Retained planning content changes before approval

- **WHEN** a retained tree, ref, schema binding or approval target no longer matches the captured planning source
- **THEN** the controller reports the mismatch and refuses authorization under the earlier target

### Requirement: Planning simplification preserves historical source authority

Supported planning captures and pins SHALL retain their original identities, source distinctions, fingerprints and authorization meaning across upgrades and retries. Simplifying new captures MUST NOT rewrite earlier evidence, collapse unequal historical trees or manufacture missing pins or approvals.

#### Scenario: Historical source trees are equal

- **WHEN** a supported retained planning attempt identifies equal index and candidate trees with existing pins
- **THEN** it remains inspectable and eligible for its existing validation without changing stored identities, hashes, refs or consumed authorization

#### Scenario: Historical source trees differ

- **WHEN** a historical attempt identifies different index and candidate trees
- **THEN** the controller validates the original distinctions using a supported compatibility path or preserves the attempt with an explicit recovery refusal
- **AND** it never selects one tree as though both had originally matched

#### Scenario: Retained source cannot be reconstructed

- **WHEN** original planning objects or required pins are absent, conflicting or unsupported
- **THEN** the system preserves the attempt and requires explicit recovery without recapturing current content as historical authority

### Requirement: Completed controlled planning enables attributable editorial revision

A successful controlled Explore checkpoint SHALL retain completed planning evidence together with the transition to plan approval. Subsequent authorized editorial replanning SHALL recognize that completed attempt. Completion MUST preserve existing admission identities and history and MUST NOT waive fresh approval or implementation gates for revised content.

#### Scenario: Proposal review calls for a second editorial revision

- **WHEN** controlled Explore completes and independent proposal review requires an editorial revision before Apply
- **THEN** an authorized new replan can use the completed attempt as its attributable predecessor rather than rejecting it as unfinished planning
- **AND** the revised plan receives its own required review and exact-content approval

#### Scenario: Checkpoint persistence is interrupted

- **WHEN** persistence is interrupted while completing controlled planning and entering plan approval
- **THEN** restart observes the earlier checkpoint or the complete paired update, never plan approval with a newly stranded incomplete attempt
- **AND** retry does not duplicate the completed admission or rewrite its source history

#### Scenario: Earlier admission is uncertain or violated

- **WHEN** an attempted editorial revision follows an unresolved admission or a retained planning violation
- **THEN** the controller refuses replacement until the applicable explicit recovery requirements are met
- **AND** ordinary completion or retry does not erase that uncertainty or violation

### Requirement: Independent full-spec Review verifies the accepted change

Independent full-spec Review SHALL assess completeness, correctness and coherence with concrete evidence, identify conflicts and explain intentionally inapplicable checks. A pass requires assessment of all applicable evidence and resolution of blocking findings and conflicts. Advisory suggestions MUST NOT expand scope. Lightweight Review SHALL verify the retained short contract.

#### Scenario: A passing report lacks verification evidence

- **WHEN** a full-spec reviewer submits a pass without the specification assessments
- **THEN** the controller rejects the report and does not archive or deliver the change

#### Scenario: A report claims success while scenario evidence is unavailable

- **WHEN** an applicable assessment is unverified or failed but the report claims success
- **THEN** the controller rejects the contradictory verdict without replacing the retained review evidence

#### Scenario: A schema intentionally omits checks

- **WHEN** the reviewer explains inapplicable schema checks and verifies all applicable checks with no blocking findings or unresolved conflicts
- **THEN** Review can pass without requiring omitted artifacts or implementing advisory suggestions

#### Scenario: A legacy pass is awaiting the Review checkpoint

- **WHEN** a retained full-spec pass has no specification verification evidence and has not advanced past the Review checkpoint
- **THEN** the controller blocks archival and explicit retry obtains fresh checks and independent Review evidence

### Requirement: Contradictory evidence does not silently redefine accepted scope

Unresolved contradictions SHALL retain their source references and conflicting expectations. Correction requires a durable scope decision even when Review labels the issue in scope. Correction within unchanged scope SHALL retain the plan and rerun checks and independent Review. Changed requirements SHALL use configured replanning approval or explicit short-contract revision. Existing archival and revision protections apply.

#### Scenario: A reviewer labels a spec and CI contradiction as in scope

- **WHEN** Review reports unresolved conflicting sources while requesting an in-scope repair
- **THEN** the controller retains uncertain scope and a durable decision, preserving the approved plan and admitting no automatic repair

#### Scenario: Obsolete expectations are confirmed

- **WHEN** a decision establishes that the approved behavior remains correct and the Supervisor explicitly retries correction of an obsolete test
- **THEN** Apply preserves the approved plan and previous checks and Review evidence are invalidated

#### Scenario: Requirements must change

- **WHEN** a decision determines the accepted behavior must change
- **THEN** full-spec work returns through replanning and configured approval of the revised plan rather than rewriting the plan during Apply or Review

### Requirement: Complete a short scope through labeled fields

A person clarifying lightweight or research work SHALL see the known goal, acceptance criteria and constraints and be able to supply missing information through labeled fields. Validation SHALL identify incomplete fields and preserve entered values. The resulting scope SHALL retain its revision identity and captured approval policy.

#### Scenario: Only acceptance is missing

- **WHEN** a lightweight issue has a goal and constraints but no acceptance criterion
- **THEN** the form preserves the supplied values, asks for observable acceptance and permits submission without hand-authoring JSON
- **AND** a valid clarification satisfies only the scope question, with the separate approval gate honored where configured

#### Scenario: Resume an older clarification

- **WHEN** the controller resumes a previously delivered scope form or an already retained valid scope answer
- **THEN** it can collect that exact binding or use the retained contract under its original policy without duplicating the question

### Requirement: Author compact plans for human reading

New compact-plan guidance SHALL ask for a brief outcome, boundaries, consequential choices and acceptance, with short action labels in the tracked checklist. Detailed behavioral scenarios and verification evidence SHALL have an appropriate source that the plan can reference. Compact planning SHALL preserve strict validation, archive behavior and the detailed schema option.

#### Scenario: Start new compact work while an older execution is active

- **WHEN** new work selects the concise guidance and another execution already has a captured schema and template digest
- **THEN** new plans receive the revised instructions and the older execution can resume against its original schema inputs
- **AND** neither path requires a duplicate worker-authored summary or delivery document
