# delivery-evidence Specification

## Purpose

Deliver reviewed changes through explicit forge policies, explain ordinary blockers and prove preservation across configured GitHub merge methods.

## Requirements

### Requirement: Readiness is exact and explains blockers

Delivery readiness SHALL be bound to the recorded repository, PR identity, target and reviewed head. It SHALL distinguish required checks, advisory checks, review requirements, draft status, mergeability and transport uncertainty. Missing or unreadable required-check policy MUST NOT imply success. Existing projects SHALL retain their conservative all-reported-check policy until explicitly configured otherwise; no-check merging SHALL require an explicit project policy. Authoritative protection observations SHALL request and validate every consumed policy field, including legacy linear-history and approving-review requirements. A valid protected-branch response MUST NOT fail solely because the controller omitted a field it requires.

#### Scenario: Advisory check fails under an explicit required-only policy

- **WHEN** all verifiably required checks pass but an advisory check fails
- **THEN** readiness reports the advisory failure separately without treating it as a required-check failure

#### Scenario: Required context has not reported

- **WHEN** a required check exists but no result for the delivered head is available
- **THEN** readiness remains waiting and names the missing requirement

#### Scenario: Forge cannot enumerate required policy

- **WHEN** the required-only policy is selected but authoritative requirement discovery is unavailable
- **THEN** readiness remains unconfirmed and never infers that an empty reported-check list permits merge

#### Scenario: PR head changes

- **WHEN** the current PR head differs from the verified delivered commit
- **THEN** merge is refused and fresh verification and authorization are required

#### Scenario: Protected branch responds with exactly the requested fields

- **WHEN** a supported protected branch returns exactly the fields selected by the controller's policy query
- **THEN** the complete response decodes and readiness applies its required checks, linear-history restriction and approving-review requirement to the exact delivered PR

#### Scenario: Linear history conflicts with the captured merge method

- **WHEN** legacy branch protection requires linear history and the execution's captured merge method is a merge commit
- **THEN** readiness reports the merge-method restriction without attempting a bypass or silently choosing squash or rebase

#### Scenario: Legacy protection requires an approving review

- **WHEN** legacy branch protection requires approving reviews and the delivered PR lacks the required approval
- **THEN** readiness reports a review blocker while preserving the separate human merge-authorization requirement

#### Scenario: Authoritative policy field is absent

- **WHEN** an authoritative protection response omits or corrupts a required consumed field
- **THEN** readiness remains unavailable or unconfirmed and no merge is submitted from that observation

#### Scenario: Branch has no legacy protection rule

- **WHEN** the authoritative target-branch response explicitly reports no legacy protection rule
- **THEN** readiness evaluates the remaining applicable rules and captured policy without fabricating a missing legacy requirement or bypassing existing checks

### Requirement: Merge method is configured and guarded

GitHub delivery SHALL support explicitly configured merge, squash and rebase methods while retaining merge as the default. Merge requests MUST enforce the expected head and required authorization without bypassing forge protections. A changed delivery method during an execution MUST NOT silently change its retained policy.

#### Scenario: Squash delivery is selected

- **WHEN** a project explicitly selects squash and current head, review, CI and authorization all match
- **THEN** the controller submits a guarded squash request for that PR identity

#### Scenario: Forge rejects configured method

- **WHEN** the forge refuses the configured method or reports an unsupported merge-queue requirement
- **THEN** the system reports the restriction without falling back to another method or bypassing protections

### Requirement: Preservation evidence covers transformed commits

Cleanup after a GitHub merge SHALL require authoritative confirmation that the exact delivered PR head was merged to the expected target and that the forge-reported resulting commit is retained by a freshly fetched target. Squash/rebase preservation MUST NOT require the original head to be an ancestor of the target, and MUST NOT accept similar patches, a branch name or a successful command exit as sufficient evidence. Branch delivery SHALL continue to require the exact intended remote commit.

#### Scenario: Squash or rebase changes commit identity

- **WHEN** the exact delivered PR is verifiably merged and its resulting commit is an ancestor of the fetched target
- **THEN** the system records source and resulting commit identities and permits retirement despite changed original commit identity

#### Scenario: Merge response is lost

- **WHEN** the merge command's response is unavailable
- **THEN** reconciliation inspects the exact PR and target before repeating the request or permitting cleanup

#### Scenario: Target no longer contains the result

- **WHEN** the forge reports a merge but the resulting commit is absent from the refreshed target
- **THEN** preservation remains unproven and the worktree is retained

### Requirement: PR content describes intent and evidence

Created PRs SHALL identify the issue title, requested outcome, relevant planning/report references and actual verification and Review results for the candidate. A reviewer SHALL be able to read the outcome, check status and Review finding above the command details. The controller SHALL render supplied text literally. Retrying delivery SHALL rediscover the same owned PR and preserve human-authored text outside its summary.

#### Scenario: Draft or ready publication

- **WHEN** a candidate is published
- **THEN** the summary distinguishes completed verification and independent Review from pending delivery steps and discloses missing evidence.

#### Scenario: Review designates a screenshot

- **WHEN** independent Review selects one retained PNG for this candidate and the target repository
- **THEN** the controller verifies its receipt and bytes before attaching it to the owned open PR. Its caption distinguishes worker-reported revision provenance. A replacement head cannot inherit the prior selection.

#### Scenario: The attachment reply is lost

- **WHEN** the upload fails or the caller loses its result
- **THEN** the publisher observes the exact PR before retrying and reuses an existing image for that selection. Temporary references cannot rewrite human text. A missing image leaves the text summary usable with a visible diagnostic.

#### Scenario: PR content is generated

- **WHEN** delivery creates a PR for a verified change
- **THEN** its title and body describe the requested change and recorded evidence rather than only the issue identifier

#### Scenario: User edits the description

- **WHEN** a subsequent delivery round updates the controller-owned evidence section
- **THEN** manually authored content outside that section remains unchanged

### Requirement: Feedback rounds retain gates and have finite scope

An explicitly enabled corrective policy SHALL support a finite number of rounds for failed checks, independent review and actionable forge findings within approved scope. Every changed head MUST obtain fresh verification and independent review and invalidate prior merge authorization. Full-spec post-archive corrections SHALL use a tracked revision planning cycle rather than mutating approved archived artifacts. Exhausted budgets, ambiguous feedback and scope changes MUST become durable decisions.

#### Scenario: Feedback changes an already delivered head

- **WHEN** an authorized correction round produces a new commit
- **THEN** old merge authorization is invalid, current checks/review are required and the PR retains its identity

#### Scenario: Full-spec correction begins after archival

- **WHEN** a delivered full-spec change requires an in-scope correction
- **THEN** a revision change passes the configured planning/task/archive gates while the prior archive remains preserved

#### Scenario: Feedback asks for unrelated work

- **WHEN** a forge comment requests work outside the accepted scope
- **THEN** the system requests a decision instead of expanding the corrective round

### Requirement: Every merge route accounts for required PR actions

Before any controller-authorized GitHub merge, the system SHALL determine required PR actions from the execution's snapshotted authority, exact repository/PR/target/head, complete fresh observations and retained action evidence. A policy-required action that has not yet been prepared SHALL remain pending; an empty action history or delayed monitor tick MUST NOT establish clearance. Policy-required ready transitions, on-ready reviewer requests, evidence replies, applicable thread resolution and eligible CI reruns SHALL be accounted for according to their configured prerequisites. A reviewer request receipt MUST NOT substitute for required submitted review approval.

Explicit completion, completion after a human merge approval and periodic reconciliation SHALL enforce the same action obligations. Missing, rejected, definitely unsubmitted, awaiting-postcondition or uncertain required actions SHALL retain a concrete wait or decision until satisfied, superseded by authoritative current evidence, or changed through an authorized policy revision. Potentially submitted actions MUST NOT be superseded solely because their source or local policy changed. Existing feedback assessment, scope decisions, external custody, verification, independent Review, exact-head authorization and forge protection requirements SHALL continue to apply.

#### Scenario: Merge is requested before the automatic action pass

- **WHEN** an addressed current-head finding requires a verified evidence reply and merge is requested while no reply action has been recorded
- **THEN** the controller retains the missing action as pending and does not send a merge request

#### Scenario: Merge approval is completed before the next monitor tick

- **WHEN** a human approves the exact delivered head while configured on-ready reviewer requests remain unfulfilled
- **THEN** completion applies the same action clearance rules as periodic reconciliation and retains the approval while the requests are handled

#### Scenario: Thread resolution depends on a reply

- **WHEN** policy requires both an evidence reply and resolution for an addressed thread and the reply is not yet confirmed
- **THEN** merge remains pending and thread resolution does not treat prepared reply content as posted evidence

#### Scenario: Manual discussion defaults remain selected

- **WHEN** current feedback has been appropriately dispositioned and automatic replies and resolution are disabled
- **THEN** the controller creates no automatic discussion obligation and still enforces forge-required conversation resolution and any explicitly admitted manual actions

#### Scenario: A required action was rejected

- **WHEN** an action required by the retained policy has been rejected without satisfying its remote postcondition
- **THEN** its rejection remains an explained blocker or decision and cannot count as successful action clearance

#### Scenario: An unsent source revision becomes stale

- **WHEN** feedback changes before a prepared action has been submitted
- **THEN** the old target is superseded with its reason, the new revision is assessed, and merge cannot use the obsolete action as evidence for the changed target

#### Scenario: An uncertain write remains unresolved

- **WHEN** a required action may have been submitted and its source is edited or a later policy decision changes the desired action
- **THEN** the system retains and reconciles the original possible effect rather than clearing uncertainty by changing the local desired action

### Requirement: Check provenance is consistent across delivery consumers

Readiness, feedback assessment and CI retry admission SHALL use consistent authoritative current-check observations. Each observation SHALL retain its source kind, stable source identity, assessed head, check name or status context, application binding when available, selected current attempt or revision, normalized state, source link when available and required/advisory classification. Same-name sources from distinct applications or source kinds MUST NOT be merged by display name. Superseded attempts MUST NOT acquire corrective authority from the state of another source.

Incomplete source pagination, mismatched heads, or insufficient identity to match an application-bound requirement SHALL remain unconfirmed rather than borrowing another source's identity. Optional job/log evidence SHALL remain supplemental and MUST NOT change authoritative required/advisory classification. Existing conservative all-reported policy, explicit required-only policy, missing-required-context waits and no-check authorization SHALL retain their meaning.

#### Scenario: Required and advisory applications use the same check name

- **WHEN** two applications report failed checks with the same display name and only the first application is required
- **THEN** readiness and feedback identify the first as blocking and the second as advisory, and the advisory source is ineligible for automatic corrective admission or CI rerun

#### Scenario: An older attempt failed but the current attempt passed

- **WHEN** a prior failed attempt remains visible in a summary while the authoritative current attempt has passed
- **THEN** feedback and retry admission use the current attempt and do not construct a new corrective request from the stale summary

#### Scenario: A commit status shares a name with a check run

- **WHEN** a commit status and an application-bound check run share a name but have distinct source identities
- **THEN** their observations remain distinct and the status cannot satisfy or inherit an application-bound check requirement by name alone

#### Scenario: Failure details are unavailable

- **WHEN** an authoritative blocking check has no readable linked Actions job or failure log
- **THEN** its blocking classification and source identity remain intact and missing supplemental details are explicitly disclosed

#### Scenario: Application identity is unavailable

- **WHEN** a policy requires a particular check application and the available source does not establish that application
- **THEN** readiness remains unconfirmed or waiting for the required source rather than accepting another same-name result

### Requirement: Publish the commit bound to final review

Final delivery SHALL bind a commit whose Git tree matches the controller’s retained tree before a remote write. Each publication attempt SHALL use that immutable commit and the owned destination. Success SHALL require confirmation of the exact remote branch head and, for PR delivery, the matching owned PR, target and head.

#### Scenario: Work changes after review

- **WHEN** the prepared commit's tree differs from the retained tree
- **THEN** delivery refuses publication before changing the remote branch or PR.
- **WHEN** the local branch moves or the worktree changes after a valid commit is bound
- **THEN** the attempt can publish only the bound commit and preserves the later work for inspection.

#### Scenario: Retry after a lost push or PR creation response

- **WHEN** a final delivery restarts with a retained publication binding and the owned remote branch already points to that SHA
- **THEN** recovery uses the original binding, reconciles the existing branch and PR, and avoids a duplicate push or PR.
- **AND** a conflicting remote head or mismatched PR results in a diagnostic and preserves the conflicting state for inspection.

#### Scenario: A newly created PR points elsewhere

- **WHEN** the forge reports PR creation but subsequent observation identifies a different head or target
- **THEN** delivery withholds successful publication evidence and the transition to awaiting merge.

#### Scenario: Branch-only publication

- **WHEN** the project uses preserved-branch delivery
- **THEN** final delivery confirms the exact SHA at the intended remote ref before recording success without requiring a PR.

### Requirement: Finishing consistently binds verification to the current candidate

Archival, publication and merge preparation SHALL freshly establish that the retained candidate belongs to the execution and approved scope, its Git head and tree match retained identity, and successful command verification and independent passing Review identify that same content. Review session binding and completed verifier retirement MUST remain valid. Applicable archive, delivered-commit and publication bindings SHALL also match at their respective gates.

#### Scenario: Verification fields exist but describe different content

- **WHEN** verification and Review receipts are present but a candidate ref, command-check head, Review head or content fingerprint differs
- **THEN** archival, publication or merge preparation refuses the applicable mismatch without treating field presence as verified content

#### Scenario: Publication or archive binds another tree

- **WHEN** delivery or merge preparation observes an archive tree, delivered commit or publication binding that differs from its current candidate
- **THEN** the mismatching gate refuses advancement and performs no corresponding publish or merge operation

#### Scenario: Review or command verification lacks its required binding

- **WHEN** the candidate content matches but Review names a foreign session, captured checks are unsuccessful or incomplete, or required verifier retirement is unconfirmed
- **THEN** the candidate cannot gain finishing authority from matching fingerprints alone

#### Scenario: Candidate changes between finishing observations

- **WHEN** an earlier candidate observation passed but candidate identity changes before a later publication or merge gate
- **THEN** that later gate observes the change and refuses the effect rather than reusing the earlier observation as lasting authority

#### Scenario: Independent Review follows an earlier producer assignment

- **WHEN** a retained candidate came from an earlier valid Apply assignment and still matches its approved scope and current verification, Review and publication evidence
- **THEN** its producer generation differing from the current controller generation is not by itself treated as a content conflict, while current action ownership and authorization remain required

### Requirement: Content consistency remains separate from action authorization

Matching candidate evidence SHALL establish content consistency only. Archival SHALL retain full-spec verification and task/archive gates; publication SHALL retain its workflow policy and ownership gates; merge SHALL retain exact-content human authorization, current generation and operation ownership, feedback obligations and forge protections. A prior observation MUST NOT become a reusable persisted readiness authorization.

#### Scenario: Consistent candidate lacks merge approval

- **WHEN** checks, Review and publication all identify the same candidate but current policy requires a missing or stale human merge approval
- **THEN** merge remains unauthorized and no merge request is sent

#### Scenario: Full-spec verification is incomplete

- **WHEN** command checks and Review identify the candidate but required specification verification or tracked implementation tasks are incomplete
- **THEN** the applicable full-spec gate still refuses advancement

#### Scenario: Action ownership is superseded

- **WHEN** a candidate observation succeeds and the operation or control generation is superseded before its effect is admitted
- **THEN** the observation cannot authorize publication or merge under the superseded owner
