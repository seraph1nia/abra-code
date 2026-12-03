# Spec Delta

## Purpose

Coordinate a bounded migration across repositories in one controller while retaining independent issue authority, exact delivered-content evidence and explicit partial outcomes.

## ADDED Requirements

### Requirement: Admit bounded campaigns with immutable identity

An authorized caller SHALL create a campaign with a stable request identity, goal, acceptance criteria, two or three registered repositories, one to three ordered stages and at most 32 member issues. Stage keys, member keys, dependencies and oracle references SHALL be unambiguous. Invalid scope, foreign repositories, cycles or conflicting retries MUST leave no partial campaign or member issues.

#### Scenario: Three-repository campaign is created

- **WHEN** an authorized caller submits valid API, SDK and consumer work with three ordered stages
- **THEN** the campaign, its immutable input and member issue mappings are committed together without admitting workers or authorizing protected checkpoints

#### Scenario: Intake response is lost

- **WHEN** the identical normalized campaign request is retried after restart
- **THEN** the original campaign and issue identities are returned without creating replacement work

#### Scenario: One member belongs to another cell

- **WHEN** any repository, dependency or member reference is outside the controller's authorized resources
- **THEN** intake rejects the whole request without creating partial records or disclosing foreign work

### Requirement: Keep existing work and planning authorities

Campaign membership SHALL reference ordinary issues and their repository-local planning artifacts. Issue status, dependencies, execution claims and campaign-stage readiness SHALL have one authoritative work graph. Campaign projections MUST NOT independently edit issue completion or mirror implementation checklists. Each member SHALL retain its existing workflow, approvals, independent checks, Review and preservation gates.

#### Scenario: A worker claims the mission is done

- **WHEN** a worker reports success while a member's authoritative verification, approval or delivery remains incomplete
- **THEN** the campaign remains incomplete and identifies the unsatisfied issue or stage evidence

#### Scenario: A campaign is viewed

- **WHEN** a user opens member progress
- **THEN** task progress comes from the actual issue and applicable OpenSpec artifacts rather than a separately editable campaign checklist

### Requirement: Capture repository bases from the campaign checkpoint

Each member SHALL receive its repository's exact authorized base from the campaign's retained initial or predecessor checkpoint. Admission SHALL verify that source identity and retain it with the execution. A branch name, current default branch or another repository's candidate MUST NOT silently replace the captured base.

#### Scenario: Contract stage follows the API expansion

- **WHEN** a later API issue starts after the expand stage delivered its compatible API revision
- **THEN** the later issue uses that retained API revision as its base and preserves its own independent execution identity

#### Scenario: A default branch advances

- **WHEN** unrelated default-branch content changes after the campaign checkpoint was captured
- **THEN** it is not silently imported into the campaign and any required rebase or revised source selection is exposed through existing authorization routes

### Requirement: Establish checkpoints from delivered predecessor revisions

A stage checkpoint SHALL identify the campaign, stage, member delivery/preservation receipts, exact repository revision vector and declared oracle/matrix digest. Passing candidate checks alone MUST NOT establish a delivered checkpoint. The initial vector and intentionally unchanged repositories SHALL be explicitly captured; missing preservation evidence SHALL prevent dependent progression.

#### Scenario: SDK candidate passed but is not delivered

- **WHEN** a contract stage is requested while its predecessor SDK has only candidate verification
- **THEN** the checkpoint remains incomplete and legacy-field removal cannot rely on that candidate as delivered compatibility evidence

#### Scenario: One repository was unchanged in a stage

- **WHEN** an expansion stage changes only the API
- **THEN** its checkpoint explicitly binds the unchanged SDK and consumer revisions alongside the delivered API revision

### Requirement: Verify the declared compatibility matrix independently

Stage acceptance SHALL require successful bounded command verification of the declared revision combinations in an independent execution environment. Verification SHALL bind the exact inputs, oracle digest, command outcome and resource identity. The pilot SHALL use one composed immutable fixture checkout with no model credentials; workers and user-supplied success flags MUST NOT issue accepted verification evidence.

#### Scenario: Individual tests pass but consumers break

- **WHEN** all changed repositories pass local checks but a declared compatibility combination fails
- **THEN** stage acceptance fails and retains the failed combination and exact source identities

#### Scenario: A verification result is forged

- **WHEN** a worker or browser submits a successful-looking result without the controller-owned operation and command evidence
- **THEN** it cannot establish a checkpoint or release dependent work

#### Scenario: Composite verification lacks qualification

- **WHEN** the intended independent environment cannot prove the pilot composition and command-only access requirements
- **THEN** the stage remains blocked with an actionable diagnostic and no controller-host fallback

### Requirement: Recover checkpoint operations without duplicated effects

Checkpoint verification SHALL retain operation identity and expected inputs before execution, preserve uncertainty across restart and reject results for changed ownership or inputs. Uncertain task allocation or command completion MUST be observed before retry. Verification consumes applicable capacity and MUST preserve evidence before resource retirement.

#### Scenario: Check reply is lost across restart

- **WHEN** an owned compatibility command completed but its acknowledgement was lost
- **THEN** recovery inspects the original operation and exact result without blindly creating another command task or accepting an unrelated result

#### Scenario: Old results arrive after input invalidation

- **WHEN** an earlier compatibility operation completes after its source vector or oracle has been superseded
- **THEN** its result remains historical evidence and cannot release the current stage

### Requirement: Preserve safety when evidence changes after admission

Dependent work SHALL revalidate its prerequisite checkpoint before publication. Observed changes to a predecessor preservation receipt, required vector or oracle SHALL block new dependent admission and publication until matching evidence is established. Validation is a bounded preflight observation, not an atomic multi-repository fence. Actual deliveries SHALL remain recorded; invalidation MUST NOT claim to undo them or authorize compensation.

#### Scenario: A predecessor ref changes after a worker starts

- **WHEN** an admitted contract-stage worker finishes after the expected predecessor delivery can no longer be proved
- **THEN** publication is refused with the stale checkpoint reason even if that worker's own checks passed

#### Scenario: Exact expected evidence is restored

- **WHEN** the same authorized source vector and oracle are independently verified again with valid preservation evidence
- **THEN** eligible reconciliation can clear the stage blocker while retaining the failed or superseded observations

### Requirement: Present partial delivery and terminal outcomes honestly

Campaign views SHALL distinguish member execution, delivered content, compatibility acceptance, pending decisions and cleanup. Completion SHALL require all declared member outcomes and final compatibility acceptance, with required retirement confirmed. A failed stage SHALL preserve earlier delivered results and block dependent progression without implying a cross-repository transaction or rollback.

#### Scenario: A later stage fails

- **WHEN** expansion is delivered but a migration check fails
- **THEN** the campaign shows the preserved expansion, failed compatibility evidence and blocked contract stage with an owner and next action

#### Scenario: Final commands pass before cleanup

- **WHEN** final compatibility passes but a required member or check resource has unconfirmed retirement
- **THEN** accepted deliverables remain visible and campaign completion remains pending cleanup

### Requirement: Keep the experiment opt-in and within one cell

Campaign creation and execution SHALL require explicit pilot enablement and existing management authority. Disabled pilot behavior SHALL preserve ordinary issue operation and historical reads without admitting new campaign work. The initial campaign MUST NOT span controller cells or automatically grant additional agent, approval or delivery authority.

#### Scenario: An ordinary installation does not enable the pilot

- **WHEN** the installation operates with existing settings
- **THEN** issue scheduling and workspace behavior remain available without requiring campaign configuration or launching evaluation work

#### Scenario: Pilot is disabled during an execution

- **WHEN** pilot admission is disabled while owned work or verification is active
- **THEN** no new campaign worker or compatibility operation is admitted, existing ownership is retained, and stop/preservation/cleanup remain available through their existing authorized paths
