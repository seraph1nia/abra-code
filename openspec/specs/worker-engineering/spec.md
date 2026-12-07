# worker-engineering Specification

## Purpose

Give managed workers repeatable design, terminology, diagnosis and behavioral verification techniques within AbraCode's existing execution roles and controller-owned gates.

## Requirements

### Requirement: Portable engineering skills are available without installing upstream workflows

The system SHALL supply offline, explicitly attributed adaptations named `abra-codebase-design`, `abra-domain-modeling`, `abra-diagnosing-bugs`, `abra-verification` and `abra-blast-radius` at central and managed worker locations. Their loading routes and any required references SHALL be usable from the assigned worktree. Registration MUST preserve unrelated repository skills and instructions and MUST NOT require an upstream plugin, model configuration, installer, runtime network fetch or access to another harness's skill directory.

#### Scenario: Worker operates in an unrelated repository

- **WHEN** a managed worker starts in a registered repository without the upstream skill packages
- **THEN** its applicable bundled engineering skills can be listed and loaded through the native skill tool without adding control files to that repository
- **AND** existing local skills and instructions remain available and unchanged

#### Scenario: Runtime has no upstream network access

- **WHEN** a worker loads a bundled engineering skill while upstream sites are unavailable
- **THEN** its procedure and required references remain usable from the installed AbraCode sources

### Requirement: Design and domain modeling respect accepted scope

Engineering guidance SHALL direct workers to assess caller-visible behavior, interface complexity, ownership and meaningful test interfaces when a design decision is relevant. Domain modeling guidance SHALL distinguish proposed terminology, existing documentation and accepted requirements. Explore SHALL capture proposed glossary or architectural decisions only within its assigned planning change; Apply SHALL update repository documentation only when covered by accepted scope; Review SHALL assess terminology and design read-only. Unresolved contradictions SHALL use the existing worker-question and scope-decision mechanisms rather than silently redefining requirements.

#### Scenario: Explore settles a new domain term

- **WHEN** planning establishes a term that belongs in the repository glossary
- **THEN** Explore records the definition and any proposed documentation task inside its assigned change
- **AND** it does not edit root documentation or treat conversational agreement as approval to implement

#### Scenario: Implementation reveals a design conflict

- **WHEN** an engineering skill recommends a design incompatible with the approved requirements
- **THEN** the worker identifies both sources through the existing decision route and stops dependent work without rewriting the accepted plan

### Requirement: Difficult bug diagnosis uses a falsifiable reproduction

Diagnosis guidance SHALL direct Apply to establish and run a bounded reproduction of the reported symptom, narrow the reproduction where useful, evaluate falsifiable hypotheses and rerun the original scenario after a fix. It SHALL distinguish a demonstrated result from an unproven hypothesis or unavailable environment, remove only its own temporary instrumentation within authorized scope, and retain reproducible regression coverage when an appropriate test interface exists. Diagnosis MUST NOT reset correction budgets, authorize production instrumentation or extend accepted scope.

#### Scenario: A correction addresses a reproducible failure

- **WHEN** Apply uses diagnosis guidance for an in-scope difficult bug
- **THEN** it identifies the failing invocation, the symptom it asserts, the tested cause and the result of rerunning that invocation after the fix
- **AND** the controller still requires its configured checks and independent Review

#### Scenario: The actual symptom cannot be reproduced

- **WHEN** the required environment or evidence is unavailable after bounded attempts
- **THEN** the worker reports the attempts and missing prerequisite through the existing reporting tools without claiming a proven diagnosis

### Requirement: Verification recipes describe real observable behavior

Verification guidance SHALL use the target repository's existing commands and harnesses to describe launch or preparation, a usable-instance health check, the relevant user action, observable expected state, evidence capture and cleanup of resources created by that verification. A recipe SHALL identify isolation requirements and distinguish temporary evidence from preserved evidence. Creating or changing repository recipes SHALL require accepted write scope; absence of a recipe MUST NOT itself trigger repository setup, extra approval, host installation or a new workflow. Existing documented checks SHALL remain usable.

#### Scenario: Apply uses an existing project recipe

- **WHEN** a relevant recipe exists in the assigned repository
- **THEN** Apply follows its documented interaction and verifies the resulting state using an isolated fixture or an explicitly authorized instance
- **AND** it reports the invocation, expected and observed behavior, evidence location and limitations without claiming cleanup preserved a deleted artifact

#### Scenario: Recipe creation is outside the change

- **WHEN** a foreign repository has no recipe and the accepted scope does not include creating one
- **THEN** Apply uses relevant existing documented verification commands or reports a concrete missing prerequisite
- **AND** it does not install a package, write a new skill or expand the plan solely to satisfy the guidance

#### Scenario: Verification starts temporary resources

- **WHEN** an authorized recipe starts an isolated process or browser and captures evidence
- **THEN** its cleanup targets only resources that run created, preserves the named evidence and does not remove controller-owned sessions or worktrees

### Requirement: Blast-radius proof follows the changed behavior beyond the diff

Blast-radius guidance SHALL direct Apply to identify the concrete safety assumption behind a risky change and test it through real code or the appropriate application interface where feasible. It SHALL account for relevant persisted formats, external contracts, retries or downstream consumers, and distinguish confirmed risks, cleared cases and unproven assumptions. Findings outside accepted scope SHALL remain decisions or follow-up recommendations rather than automatic implementation tasks.

#### Scenario: Persisted state changes

- **WHEN** a change's safety depends on older persisted state remaining readable
- **THEN** the proof exercises representative retained input through the actual decoder or application path and states the observed outcome
- **AND** citing the new type declaration alone is not presented as runtime proof

#### Scenario: A safety assumption remains unproven

- **WHEN** the relevant runtime condition cannot be exercised
- **THEN** the worker labels the assumption and its verification limitation explicitly for independent Review

### Requirement: Independent Review assesses engineering evidence under existing gates

Review guidance SHALL assess applicable behavioral proof, design and terminology against the adopted candidate verified by the controller. Submitted implementation SHALL include applicable content initially staged, unstaged or untracked in Apply's checkout, collected into that candidate before verification. Unsubmitted changes in the Review actor MUST NOT become verified evidence. Guidance SHALL distinguish source inspection, a matching controller check receipt, accessible observed results and unavailable evidence. Review SHALL be permitted to run in-scope tests and isolated fixtures in its independent sandbox while preserving the adopted candidate's source and HEAD. Those local observations SHALL supplement, not replace, configured controller verification. Applicable unverified behavior MUST NOT be labeled verified solely because a skill was available, loaded or mentioned. Full-spec work SHALL use the existing completeness, correctness, coherence and conflict assessments; lightweight work SHALL use its accepted short contract. No additional report endpoint, skill-use receipt or lifecycle phase SHALL be required.

#### Scenario: Proof code has not been committed

- **WHEN** relevant implementation or proof content remains staged, unstaged or untracked in Apply's checkout before candidate submission
- **THEN** candidate collection includes that content before independent verification and Review
- **AND** Review assesses the resulting adopted candidate rather than an earlier committed diff or unsubmitted files in its own checkout

#### Scenario: Ad hoc output is not available to Review

- **WHEN** Apply reports having run a proof but Review cannot inspect its result or a matching configured check covering it
- **THEN** Review discloses the missing applicable evidence through its existing report instead of treating the worker's statement or a scratch path as proof

#### Scenario: Review runs a scoped test

- **WHEN** Review runs a relevant repository test or temporary fixture from its independent sandbox without changing the adopted candidate's source
- **THEN** the command is permitted and the report distinguishes its observed result from the retained controller check receipt
- **AND** a failed or unavailable check is reported accurately without weakening the accepted requirements

### Requirement: AbraCode supplies a verified repository recipe

AbraCode SHALL include a repository-owned verification recipe and feature map grounded in its existing disposable-repository and native-server harnesses. The map SHALL cover full-spec approval and implementation, lightweight correction, and preservation/retirement or restart behavior supported by the implementation baseline. Each journey SHALL identify its invocation or harness entry, expected observable results and limitations. At least one mapped journey SHALL be executed end to end before the recipe is declared usable. Recipe execution MUST NOT mutate the operator's active service, production repositories or user remotes.

#### Scenario: Contributor follows the shipped recipe

- **WHEN** a contributor executes a documented journey in the repository's test environment
- **THEN** the journey drives the existing isolated harness, reports its actual observed outcome and identifies the evidence that remains after teardown

#### Scenario: Planned finishing behavior is not implemented

- **WHEN** the independent finishing change has not supplied a proposed behavior in the implementation baseline
- **THEN** the recipe identifies that limitation and maps available behavior without claiming the proposed journey already passes

### Requirement: Investigation setup stays local to the assigned sandbox

Workers SHALL be permitted to prepare documented dependencies and temporary processes for in-scope investigation inside their assigned sandbox, subject to explicit authored denials. Non-Apply source-changing experiments SHALL use separate scratch copies. Local setup MUST NOT authorize host provisioning, external writes, scope changes or weaker controller checks. Missing prerequisites SHALL use existing reporting routes.

#### Scenario: Apply installs documented workspace dependencies

- **WHEN** an in-scope check needs dependencies declared by the repository and Apply runs its documented workspace installation
- **THEN** the operation is permitted without a separate permission request for routine sandbox setup
- **AND** tracked manifest or lockfile changes remain subject to accepted scope
- **AND** independent verification still uses its own configured environment and commands

#### Scenario: Investigation needs a temporary fixture

- **WHEN** Explore, Review or Research starts an in-scope temporary fixture or documented dependency preparation in its assigned sandbox
- **THEN** shell policy permits the operation without adding a mandatory setup step to every assignment
- **AND** source-changing experiments use separate scratch copies and cleanup targets only resources the worker created

#### Scenario: Dependency setup needs authority outside the actor

- **WHEN** preparation requires unavailable credentials, changed egress policy, host installation or a material accepted-scope change
- **THEN** the worker reports the first specific failure and the smallest required repair through its existing worker tools
- **AND** local shell availability does not grant that additional authority

### Requirement: New Review reports match the actual actor checkout

Before accepting each new Review report, the controller SHALL verify the assigned actor's HEAD and source tree against the adopted candidate and recheck current assignment authority before recording its receipt. Tracked, staged and unignored changes SHALL refuse acceptance; ignored dependency caches SHALL be permitted. Unavailable validation SHALL refuse acceptance. Previously accepted duplicate reports SHALL retain receipt-based replay.

#### Scenario: Review mutates source after reading the verified diff

- **WHEN** Review has read all required diff pages and then edits or stages a tracked file, creates an unignored file, or changes HEAD through shell
- **THEN** its new passing or failing report is refused even though the controller's candidate objects and diff coverage are unchanged
- **AND** no new review receipt or workflow advancement is recorded and the changed actor files remain preserved

#### Scenario: Review setup leaves only ignored dependencies

- **WHEN** Review's HEAD equals the adopted candidate and its only additional files are ignored dependency caches or build output
- **THEN** source validation succeeds using Git's tracked, staged and unignored-file semantics
- **AND** separate scratch experiments outside the checkout do not contaminate its source identity

#### Scenario: Index differs while working bytes match the candidate

- **WHEN** Review modifies a tracked file, stages the change, then restores only its working bytes to the adopted candidate without updating the index
- **THEN** a new report is refused because the actual index still differs, even though HEAD and the working-file tree match the candidate

#### Scenario: Actor observation or assignment changes during acceptance

- **WHEN** the current Review actor cannot confirm its checkout or its assignment, generation or candidate changes before receipt creation
- **THEN** report acceptance is refused without substituting controller object identity for the missing actor observation

#### Scenario: Worker repairs a dirty checkout deliberately

- **WHEN** Review preserves its changed files, deliberately restores the assigned candidate checkout, reruns any invalidated proof and submits a new report call under current authority
- **THEN** the clean report can pass the existing acceptance checks without resetting the correction budget or altering the candidate

#### Scenario: Accepted report acknowledgement is lost

- **WHEN** a report already has a durable accepted receipt and its identical delivery is retried after response loss or actor retirement
- **THEN** the original accepted result is returned without requiring a new live actor check or recording another receipt
