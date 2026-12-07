# Worker engineering delta

## MODIFIED Requirements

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

## ADDED Requirements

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
