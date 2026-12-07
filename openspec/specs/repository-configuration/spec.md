# repository-configuration Specification

## Purpose

Keep the repositories AbraCode intends to manage in its personal YAML while retaining native registration, inspection and active execution evidence as separate runtime responsibilities.

## Requirements

### Requirement: Declare intended repository settings in the personal configuration

Repository YAML SHALL declare stable IDs, repository URLs or supported checkout paths, targets, verification commands and optional policies. Runtime registration SHALL separately retain inspected identity, resolved paths, native project IDs and readiness evidence. A declaration MUST NOT imply readiness or authorize initialization, verification or delivery.

#### Scenario: User adds a remote to YAML

- **WHEN** a valid repository declaration exists but has not been reconciled
- **THEN** configuration inspection identifies it as declared/pending and work admission does not assume registration or readiness

#### Scenario: Repository needs setup

- **WHEN** explicit reconciliation inspects a declared repository lacking OpenSpec or verification setup
- **THEN** its registration exposes the existing setup blockers without initializing or modifying the target branch implicitly

### Requirement: Save repositories added through Abra to configuration

An explicitly requested repository add or settings update through Abra SHALL persist the intended declaration in the selected YAML and apply it through the existing inspected registration route. Successful results SHALL distinguish declaration persistence from registration/readiness and identify any remaining blocker. Unrelated configuration and comments SHALL be preserved. Writes SHALL be atomic and serialized, detect conflicting external edits, and reuse stable operation identity on retry.

#### Scenario: Abra adds a requested repository

- **WHEN** the user asks Abra to add a repository and its declaration and inspected registration succeed
- **THEN** the repository remains declared after restart and no second personal registry file must be edited

#### Scenario: User edits YAML while Abra prepares an update

- **WHEN** the file changes after it was read for a pending update
- **THEN** the update detects the conflict and preserves the user's changes rather than overwriting the file

#### Scenario: Configuration cannot be written

- **WHEN** the declaration file is read-only or atomic replacement fails
- **THEN** the action reports an unpersisted declaration and does not claim a completed add backed only by a hidden runtime registration

### Requirement: Reconcile declarations explicitly and recover partial work

Documented apply and repository tools SHALL reconcile declarations through identity validation and onboarding with bounded per-repository results. Static validation and startup MUST NOT clone, fetch or register implicitly. Unchanged apply SHALL reuse registration identity without duplicate clones or registrations. Partial progress SHALL remain inspectable and retryable; YAML and native registration MUST NOT be presented as one atomic commit.

#### Scenario: YAML persists but remote inspection fails

- **WHEN** the declaration has been saved and the remote cannot be inspected
- **THEN** the action reports saved configuration with a pending/failed registration and retry reuses that declaration

#### Scenario: Apply is interrupted after registration

- **WHEN** registration may have succeeded before the response was lost
- **THEN** a retry reconciles the existing stable identity before attempting another registration

#### Scenario: Static inspection is requested

- **WHEN** the user validates or displays configuration
- **THEN** the command reports declaration status without running the apply route

### Requirement: Configuration changes do not silently retarget active work

Applying declaration changes SHALL update settings for subsequent work while preserving active executions' captured remote/base, target, verification, approval and delivery evidence. Equivalent remotes SHALL be normalized for duplicate detection. A stable ID MUST NOT be silently rebound to another repository. Changes requiring a repair of active work SHALL be surfaced through existing controller gates.

#### Scenario: Target branch changes while a PR is active

- **WHEN** the declaration is changed and applied during an active execution
- **THEN** new work uses the new target selection and the active execution retains its recorded delivery target

#### Scenario: Same repository is declared through equivalent URLs

- **WHEN** declarations use equivalent SSH and HTTPS identities under different IDs
- **THEN** validation/reconciliation reports the duplicate rather than registering separate repositories

### Requirement: Removing a declaration never implicitly removes resources

Removing a repository declaration SHALL prevent new work for that undeclared registration and SHALL expose any retained registration and owned work as no longer declared. Existing work and history SHALL remain inspectable and retain their existing recovery/lifecycle routes. Configuration application MUST NOT delete clones, worktrees, sessions or issues, close active work, revoke a recorded receipt or rebind an ID to simulate removal.

#### Scenario: User removes an active repository from YAML

- **WHEN** the changed configuration is applied
- **THEN** new starts are blocked for that registration, active resources and history remain preserved, and the result explains their retained status

#### Scenario: User restores the same declaration

- **WHEN** a previously omitted repository is declared again with the same verified identity
- **THEN** reconciliation reuses its existing registration and history without creating a second resource set

### Requirement: Admit managed work through one AX configuration

Repository execution declarations SHALL describe the supported AX installation, Workspace and Gateway references without direct-backend or private-template overrides. Offline validation SHALL reject unsupported declarations without accessing infrastructure. Missing configuration SHALL block managed admission with an actionable diagnostic and MUST NOT launch a host worker or implicitly install infrastructure.

#### Scenario: An old execution declaration is supplied

- **WHEN** configuration selects direct Substrate execution or supplies removed private-template or profile overrides
- **THEN** offline validation rejects it without stripping the obsolete fields, selecting a fallback or contacting infrastructure

#### Scenario: A repository lacks AX configuration

- **WHEN** managed work is started for a repository without the required AX declaration
- **THEN** admission explains the required setup before creating a worker, admitting a prompt or allocating a controller-host checkout

#### Scenario: Configuration is inspected offline

- **WHEN** an operator validates or displays a supported AX declaration while its installation is unavailable
- **THEN** static inspection reports the declaration without enrollment, qualification, Task allocation or repair and does not claim live readiness

### Requirement: Capture AX inputs for each execution

New executions SHALL retain their selected AX configuration and qualification inputs. Later repository configuration changes SHALL apply to subsequent admissions without retargeting retained Task, Workspace, Gateway or actor identities. A changed definition SHALL require applicable requalification or explicit recovery rather than adoption under old evidence.

#### Scenario: A repository selects a new Workspace or Gateway

- **WHEN** an operator applies changed AX references during active work
- **THEN** subsequent executions use the new qualified references while the active execution retains its captured resources and ownership

#### Scenario: A referenced resource changes under its name

- **WHEN** a captured shared resource is edited or recreated under the same name
- **THEN** the affected execution refuses operations requiring the original resource instead of adopting the changed resource or fabricating replacement custody

### Requirement: Enroll a persistent AX local installation explicitly

Explicit local enrollment SHALL produce persistent repository execution settings bound to the observed AX installation and approved Workspace/Gateway references. Restart MUST NOT depend on acceptance-fixture paths or hand-authored qualification receipts. Missing or unsupported enrollment SHALL block managed admission without a host-worker fallback, implicit platform installation or cluster start.

#### Scenario: An operator enrolls a local installation

- **WHEN** the supported local platform and required Abra resources have passed enrollment and qualification
- **THEN** its emitted configuration can admit managed work after application restart using the same installation, resources and scoped access without copying administrator or model secrets into repository settings

#### Scenario: Enrollment configuration is inspected offline

- **WHEN** static configuration validation or display runs without the local cluster
- **THEN** it validates and identifies declared references without creating state, installing tools, starting the cluster, enrolling or qualifying work, or claiming live readiness

#### Scenario: Local setup has not been completed

- **WHEN** a repository starts managed work with absent or incomplete local enrollment
- **THEN** admission explains the explicit native setup or enrollment step before allocating a Task, admitting a worker prompt or using a controller-host worker

### Requirement: Declare model access through qualified endpoint references

Model-access configuration SHALL identify the selected provider/model, endpoint and applicable enrolled Gateway for direct API access or in-cluster subscription access. API-key configurations MUST NOT require LiteLLM. Provider keys, proxy keys, master keys and OAuth state MUST NOT appear in repository settings or safe configuration output. Missing access MUST NOT silently select another route or model.

#### Scenario: An operator chooses direct provider API access

- **WHEN** a repository has a qualified HTTPS provider endpoint with native Gateway credential injection
- **THEN** its configuration remains usable with LiteLLM absent and retains the selected provider/model and secret references without embedding their values

#### Scenario: Subscription access is unavailable

- **WHEN** the configured in-cluster LiteLLM service or subscription login is unavailable
- **THEN** managed admission reports the missing route or reauthentication requirement without falling back to an old Compose gateway, direct paid API access or another model

### Requirement: Preserve installation binding across native local lifecycle changes

Repository declarations and executions SHALL distinguish stable local installation identity from its context name and operational availability. Configuration changes SHALL govern subsequent work while existing executions retain captured installation, resource, source and approval evidence. A recreated cluster or changed definition MUST NOT inherit authority from a retained name or an earlier qualification receipt.

#### Scenario: A stopped installation returns with the same identity

- **WHEN** the operator starts the original local cluster through AX and required inputs remain qualified
- **THEN** observation reuses existing enrollment and retained execution evidence without resetting state, fabricating resources or automatically resuming paused work

#### Scenario: The local cluster is deleted and recreated

- **WHEN** the same context or cluster name resolves to a new installation identity
- **THEN** old executions remain bound to their original evidence and unavailable for mutation, while explicit enrollment and qualification are required before new work uses the new installation

#### Scenario: A repository changes its Workspace or Gateway

- **WHEN** an operator applies new local execution references while work exists
- **THEN** new admissions require applicable qualification and existing work retains its original references rather than silently adopting new definitions

### Requirement: Guide the operator to readiness for the selected workflow

Chat and the web workspace SHALL explain the same observed readiness facts for the same repository and workflow. Guidance SHALL identify the consequence, the responsible person or subsystem, and a feasible next action for each blocker. Observing readiness SHALL leave repository registration, qualification, managed work and approvals under their existing owners.

#### Scenario: Ask before registering a project

- **WHEN** a developer has a working Abra service and model and zero registered repositories
- **THEN** they can ask a question in Chat and receive an answer without starting setup, registering a project, or allocating a worker.

#### Scenario: Reach a first lightweight fix

- **WHEN** a developer selects a lightweight fix in a registered repository lacking verification commands and AX qualification
- **THEN** the guidance identifies both prerequisites and who can resolve them. After each authorized step, a fresh observation shows what remains. OpenSpec initialization is unnecessary for this workflow.

#### Scenario: Different work needs different setup

- **WHEN** the developer switches from lightweight work to full OpenSpec or a read-only investigation
- **THEN** guidance reflects the selected workflow's actual checks and planning requirements and distinguishes repository setup from task-specific waits such as occupied worker capacity.

#### Scenario: A prerequisite cannot be observed

- **WHEN** the model inventory or worker environment cannot be reached
- **THEN** independently known facts remain visible and unavailable evidence is identified with a way to inspect or retry it. An available model listing alone does not establish authentication. An operator with an unusable Chat model can obtain the next diagnostic step through the web workspace or documented local entry point without a model turn.
