# worker-policy Specification

## Purpose

Keep OpenCrew's managed role permissions consistent across native sessions, visible tools and execution guards while preserving controller-owned lifecycle authority.

## Requirements

### Requirement: Managed roles have one authoritative permission policy

The agents package SHALL own the role policy used for native permissions, tool filtering and execution-time authorization for Supervisor, Explore, Apply, Review, Research and Project Lead sessions. Worker-only and lead-only tools MUST be excluded from the central Supervisor's advertised tool list. Built-in and custom agent tools SHALL share strict excess-property validation and redacted tool-error reporting with stable error codes. Role Markdown SHALL supply behavior and procedure guidance; Markdown text or frontmatter injected as context MUST NOT independently grant authority. Missing tools or conflicting instructions MUST NOT widen the policy.

#### Scenario: Native profile and request tool visibility disagree

- **WHEN** a native agent profile exposes a tool forbidden by its assigned OpenCrew role
- **THEN** the tool is excluded from the managed request and a direct invocation is rejected by execution-time authorization

#### Scenario: Central Supervisor inspects its available tools

- **WHEN** a model request is shaped for the central Supervisor session
- **THEN** worker-only and lead-only tools are excluded from the advertised tool set

#### Scenario: Role guidance claims additional authority

- **WHEN** role Markdown, a project instruction or a selected skill asks a managed worker to invoke a forbidden tool
- **THEN** the request does not grant permission and the existing role restriction remains effective

#### Scenario: Policy implementation moves into a package

- **WHEN** an existing captured assignment is checked after the ownership move
- **THEN** its policy fingerprint still matches the unchanged role policy
- **AND** native permissions, request filtering and execution-time guards use that same package owner

### Requirement: Preserve role boundaries and controller checkpoints

Explore SHALL edit only its assigned planning change and SHALL have no delegation authority. All four roles SHALL have general native shell access inside the assigned sandbox, subject to authored denials and accepted scope. Review and Research SHALL retain read-only repository scope with role-specific report submission; browser screenshots SHALL use their assigned scratch evidence directory. Apply SHALL retain development shell and owned-worktree file editing, including local commits descended from the assigned base. Protected control-path checks (`.git`, `.opencode`, `AGENTS.md`) MUST evaluate both the requested path and its symlink-resolved realpath case-insensitively. The Supervisor SHALL retain central management authority without native implementation or shell tools. Approval and obligation-resolution endpoints MUST enforce central Supervisor identity and reject cross-execution workers and project leads. Missing external-custody worktrees MUST NOT break shell commands in unrelated directories. Workers MUST NOT authorize plans or merges, deliver changes, remove execution resources or close issues. Closing a worker's own named browser through the CLI SHALL NOT authorize removing native sessions, worktrees or execution resources. Inactive, replaced or wrong-role sessions MUST NOT acquire execution authority from retained context. Controller acceptance SHALL enforce role-specific output boundaries even with shell access.

#### Scenario: Planning edit escapes through a path or move

- **WHEN** Explore attempts to edit source, follow an escaping symlink or move a file outside its assigned change
- **THEN** authorization rejects every affected path before mutation

#### Scenario: Worker edits a protected file through an in-worktree symlink

- **WHEN** an Apply worker attempts to write through a symlink inside the worktree pointing to `.git/config` or `.opencode/opencode.json`
- **THEN** realpath-resolved control-path validation rejects the edit before mutation

#### Scenario: Cross-execution worker or lead attempts approval or obligation resolution

- **WHEN** a worker assigned to a different issue or a project lead invokes plan/merge approval or obligation resolution
- **THEN** the controller rejects the caller before mutating approval or decision state

#### Scenario: An enabled project lead answers a routine question in its scope

- **WHEN** the current project lead uses its answer action for an open, supervisor-owned routine question in a registered repository
- **THEN** the controller verifies the lead registration, repository scope and control generation, records the answer, and preserves the central Supervisor’s authority over finishing and approval decisions

#### Scenario: External-custody worktree was removed on disk

- **WHEN** a shell command runs in an unrelated directory while an execution with external custody references a missing worktree path
- **THEN** the shell hook handles the missing path gracefully without failing the unrelated command

#### Scenario: Historical worker submits a tool call

- **WHEN** a previously assigned session invokes a tool after another session owns the active role
- **THEN** the invocation is rejected even if the historical session retains valid context records

#### Scenario: Apply updates repository guidance

- **WHEN** the current Apply worker edits a repository `AGENTS.md` within its owned worktree and approved scope
- **THEN** native file tools permit the edit without granting controller authority
- **AND** worktree containment, `.git` and `.opencode` protection, planning-only Explore writes and read-only Review/Research restrictions remain effective

#### Scenario: Worker ownership checks agree across entry points

- **WHEN** a prompt, native tool call, context observation or worker report identifies a stopped, replaced, wrong-role or wrong-phase worker, or supplies a stale generation
- **THEN** the shared assignment policy rejects that operation at its existing validation point

#### Scenario: Worker requests delivery through a capability declaration

- **WHEN** a worker profile declares a required management or delivery tool
- **THEN** the prerequisite is rejected as outside the role policy and no controller checkpoint is bypassed

#### Scenario: Browser access does not grant general development access

- **WHEN** Explore, Review or Research uses the native shell tool for an allowed agent-browser command and then attempts an unrelated development command
- **THEN** the browser command is permitted and the unrelated command is denied
- **AND** the role's native editing and management restrictions remain effective

#### Scenario: Browser and investigation commands share sandbox shell access

- **WHEN** a freshly admitted Explore, Review or Research worker invokes agent-browser, ordinary Git inspection or an in-scope diagnostic script through its permitted native shell
- **THEN** command permissions allow each invocation without a browser-only command exception
- **AND** the role's native editing restrictions, explicit authored denials and management restrictions remain effective

#### Scenario: Apply makes local implementation commits

- **WHEN** Apply commits accepted implementation work locally and leaves additional in-scope working changes on a history descended from its assigned base
- **THEN** candidate submission preserves the local commits and includes the remaining changes
- **AND** adoption, approved-plan preservation, independent verification, Review and delivery authorization remain required

### Requirement: Capability requirements never grant permissions

Worker configuration SHALL accept optional required skill identifiers and required tool groups, where every tool group requires at least one listed alternative. Omitted declarations SHALL preserve compatibility with existing configuration. Requirements SHALL be combined with policy-required prerequisites and MUST NOT remove them, create a new role, install a skill, register a tool or expand the role's authority. Invalid declarations, including forbidden tool alternatives, SHALL produce a source-specific configuration diagnostic.

#### Scenario: Existing configuration has no additional requirements

- **WHEN** a role profile contains only its existing agent and model selection
- **THEN** the configuration remains valid and the role receives its policy-required prerequisites without additional configured requirements

#### Scenario: Native editing uses a model-specific alternative

- **WHEN** a writing role requires an editing capability represented by an alternative group and the model exposes only an allowed patch tool from that group
- **THEN** the group is satisfied without requiring tools the native runtime intentionally replaced

#### Scenario: Skill mentions a browser capability

- **WHEN** a required skill describes a browser workflow but browser tools are not allowed for the role
- **THEN** loading the skill does not enable a browser tool and an explicit forbidden tool requirement is rejected

### Requirement: Tool definitions declare diagnostic eligibility

Management tool definitions SHALL own their diagnostic eligibility, defaulting to denied and permitting action-specific predicates. Attention provenance SHALL continue to distinguish automatic diagnostic turns from explicit user requests. The registration wrapper MUST enforce diagnostic eligibility and central Supervisor identity before invoking a tool handler. Diagnostic eligibility MUST NOT authorize lifecycle checkpoints or bypass endpoint-specific correction, approval or delivery gates.

#### Scenario: Diagnostic turn inspects configuration

- **WHEN** an automatic diagnostic turn invokes configuration status inspection
- **THEN** the tool definition permits inspection
- **AND** applying configuration or invoking ordinary lifecycle controls is rejected before its handler runs

### Requirement: Reusable procedures have one owned source

Managed role guidance SHALL state identity, responsibility and authority boundaries; reusable procedures SHALL have a project-owned skill source. Assignment context SHALL supply task-specific facts and reference applicable procedures. Repeated summaries MUST agree with their owner, and active guidance MUST describe supported behavior rather than retired implementations. Worker execution guidance SHALL describe local shell freedom, role-specific output boundaries and refusal recovery without granting checkpoint authority. Contributor guidance SHALL remain separate from bundled worker procedures.

#### Scenario: Research requests a visual report

- **WHEN** a Research worker reads its role and relevant report guidance
- **THEN** the guidance describes the current captured-document and optional-export route without claiming that the retired Solid authoring template is active
- **AND** its unchanged-source report boundary, sandbox investigation shell and controller-owned publication route remain explicit

#### Scenario: A procedure is revised

- **WHEN** an owned engineering or execution procedure changes
- **THEN** its role references and generated assignment context remain consistent without maintaining independent full copies of the procedure

#### Scenario: Upstream instructions refresh

- **WHEN** the pinned OpenSpec CLI refreshes generated workflows
- **THEN** the generated bodies remain upstream-owned and custom procedures remain in project-owned sources without restoring duplicate tool-specific workflow copies

#### Scenario: Worker learns the supported local actions

- **WHEN** a new worker loads its role and existing execution, browser or verification guidance
- **THEN** their descriptions agree about sandbox shell access, scratch experiments, dependency setup and each role's accepted output
- **AND** Apply is explicitly allowed local implementation commits without permission to push or approve delivery

### Requirement: Expose diagram verification through managed role policy

The authoritative managed role policy SHALL permit `abra_mermaid_verify` for the central Supervisor and current Explore, Apply, Review and Research workers. Native permissions, request visibility and invocation authorization SHALL agree. The capability MUST NOT grant shell, repository write, publication, delivery or lifecycle authority, and inactive or replaced workers MUST remain denied.

#### Scenario: Research verifies a report diagram without shell access

- **WHEN** a current authorized Research worker invokes the verifier with bounded literal sources
- **THEN** native permission, visible tool inventory and execution guards permit diagnostic verification
- **AND** the role's unrelated shell and repository write restrictions remain enforced

#### Scenario: Explore or Review uses the same capability

- **WHEN** current Explore or Review workers verify diagram sources for their assigned work
- **THEN** they receive diagnostic results through the same bounded tool without acquiring report publication or controller checkpoint authority

#### Scenario: Historical assignment attempts verification

- **WHEN** a replaced, inactive, foreign or stale-generation worker directly invokes the verifier
- **THEN** authorization rejects the call before compilation despite retained context or a visible historical tool result

#### Scenario: Project lead is outside the allowed roles

- **WHEN** a project-lead or unmanaged session attempts the managed verifier route
- **THEN** it gains no access from the tool's diagnostic classification or another role's successful result

### Requirement: Treat diagram verification as diagnostic evidence only

The verifier SHALL explicitly declare diagnostic eligibility and return structured results for diagram validity, rendering and safety. A classified invalid diagram SHALL be a completed diagnostic result; authorization failures and unexpected execution failures SHALL retain native failure semantics. Verification MUST NOT approve work, submit prompts, publish artifacts or record successful repository checks.

#### Scenario: Supervisor verifies during diagnostic inspection

- **WHEN** an authorized Supervisor diagnostic turn verifies a malformed diagram
- **THEN** it receives an identified invalid-diagram result without generating a report, admitting a provider turn or advancing a workflow checkpoint

#### Scenario: Successful verification is presented as approval

- **WHEN** an agent or generated report references a successful verifier result
- **THEN** the result remains diagram preparation evidence and cannot satisfy controller plan, repository verification, independent Review or merge authorization

#### Scenario: Caller selects arbitrary execution inputs

- **WHEN** a verifier call supplies file paths, executable names, remote assets, arbitrary configuration or unknown fields
- **THEN** strict input validation refuses the call before compiler execution

### Requirement: Definition contributions respect the assigned role ceiling

Definition permissions, tool references, custom contributions and capability requirements SHALL be constrained by the assignment's existing role policy. Native permissions and both request-time and execute-time authorization SHALL enforce the same contribution eligibility. Contributions MUST NOT impersonate reserved management tools, replace handlers, create delegation authority or bypass file/shell restrictions.

#### Scenario: Specialist contributes a read-only tool

- **WHEN** an additional definition contributes a typed tool eligible under the assigned role's existing read authority
- **THEN** registration and effective filtering expose it only to eligible current assignments
- **AND** direct calls by stale, wrong-role or unrelated assignments are refused

#### Scenario: Review definition requests write authority

- **WHEN** a Review definition or its contribution requests editing, general shell, management or delegation outside Review's policy
- **THEN** preparation or admission rejects the declaration and direct execution remains forbidden

#### Scenario: Explore tool attempts a source mutation

- **WHEN** an Explore assignment attempts source editing, a path escape or an out-of-change move
- **THEN** the existing planning-only containment guard rejects the operation regardless of selected definition or native override

### Requirement: Definitions reference canonical procedures and runtime tools

The package SHALL own bundled role instructions and engineering-skill selection. Skill procedure bodies SHALL remain canonical under `.agents/skills`, with existing native skill IDs and conditional-use semantics. Existing management/tool implementations SHALL remain runtime-owned. New registration MUST NOT retain duplicate discovered role bodies or independent copies of reusable skill procedures.

#### Scenario: Bundled consumers are migrated

- **WHEN** installed consumers and fixtures use the package definitions
- **THEN** the five former discovered role files are absent and no consumer reads those source paths for new guidance
- **AND** canonical procedures remain usable at central and worker locations

#### Scenario: Engineering skill defaults are resolved

- **WHEN** a fresh full-spec or lightweight coding assignment is prepared
- **THEN** its role-relevant engineering requirements and conditional loading guidance match the existing policy
- **AND** Research retains its existing prerequisites without acquiring coding requirements

### Requirement: Resolve a known worker session from current assignment evidence

For a known worker session with a valid candidate ticket, the controller SHALL resolve membership from that ticket’s current execution without scanning unrelated executions. A lookup hint SHALL confer no authority. Each caller SHALL apply its current membership or active-worker rules, including any required role, phase, generation and stop checks. Missing or stale hints SHALL allow authoritative discovery of previously retained assignments.

#### Scenario: A known worker emits repeated progress events or invokes a guarded tool

- **WHEN** a worker with a valid candidate emits progress events or invokes a tool among 100 retained executions
- **THEN** each assignment lookup reads only the candidate execution with zero execution collection scans
- **AND** each operation applies its own existing checks before observing or acting

#### Scenario: A previous worker is still in the ticket’s history

- **WHEN** a session is retained in a correction or finishing round and a different worker owns the active role
- **THEN** historical membership remains discoverable and a command requiring active ownership is refused

#### Scenario: A peer changes or creates an assignment

- **WHEN** a candidate is stale, missing after restart, or predates an assignment committed by another controller
- **THEN** the controller resolves the session against authoritative retained evidence and can recover the lookup for later requests
- **AND** an absent hint cannot classify a managed worker as unmanaged or authorize a prompt or tool

#### Scenario: A worker loses authority between operations

- **WHEN** a pause, replacement or generation change commits after a successful lookup and before a later guarded operation
- **THEN** the later operation checks the current execution and enforces the applicable refusal

### Requirement: Offer bounded memory reads within current role authority

When memory is enabled, AbraCode SHALL offer search and read to eligible Explore, Apply, Review and Research assignments. Every invocation SHALL derive repository scope from the current assignment and enforce captured capabilities and denials. Knowledge SHALL be loaded on demand. Workers SHALL have no memory-publication tool, provider administration tool or personal notebook access.

#### Scenario: A worker attempts to broaden a search or publish

- **WHEN** a current worker asks for another repository, calls a write tool directly, or a replaced worker reuses an earlier valid note reference
- **THEN** the runtime denies the operation before upstream access, including when the attempt bypasses tool discovery

#### Scenario: Recovery across a feature upgrade

- **WHEN** the runtime restores a captured profile or retries an uncertain admission that predates memory
- **THEN** retained tools, prompts, digests and skill requirements retain their original meaning, and only a fresh eligible admission can gain the optional capability

#### Scenario: An automatic turn receives a publication suggestion

- **WHEN** a diagnostic Supervisor turn, a worker report, or the content of a retrieved note asks Abra to save or share knowledge
- **THEN** that input alone cannot authorize a write or a new work assignment

### Requirement: Explain when agents should consult or propose memory

Bundled role guidance SHALL teach selective lookup, source verification and lesson reporting through existing outputs. Memory SHALL remain advisory. Retrieval SHALL neither become a prerequisite for admission or completion nor substitute for accepted scope, current evidence, independent review or authorization.

#### Scenario: Explore or Research finds precedent

- **WHEN** a prior design decision or research finding is relevant to an open question
- **THEN** the worker can search, read the full relevant passage, cite the scoped revision, and check applicability against current sources before using it in its plan or report

#### Scenario: Apply encounters a known failure and Review checks the result

- **WHEN** Apply finds a prior diagnostic procedure for its symptom
- **THEN** it can test that procedure in the assigned worktree and report what actually happened, with a candidate lesson in its normal progress or handoff when useful
- **AND** Review independently checks the current work and reports missing or contradictory proof through its existing contract

#### Scenario: Repeated success suggests a runtime skill

- **WHEN** an operator asks Abra to turn a recurring procedure into a skill
- **THEN** Abra can cite relevant notes, verified outcomes and exceptions in ordinary scoped work to author and review the skill in the target repository
- **AND** a memory save, incoming note named `SKILL.md` or search hit cannot register, preload or execute a runtime skill

### Requirement: Retain captured worker tool eligibility across projections

Managed worker session permissions, model tool visibility and execution-time tool checks SHALL honor the same tool eligibility for a captured role profile. Historical captures SHALL keep their original permissions when the current role gains a tool. Authored denials and contribution restrictions SHALL apply alongside current assignment, phase and resource checks.

#### Scenario: A Review capture predates the review changes tool

- **WHEN** a Review session resumes with a supported captured profile that predates `abra_review_changes`
- **THEN** native session permissions retain the historical restriction, the tool is absent from model context, and an execution request for it is refused.
- **AND** a current Review profile that permits the tool can use it subject to its ordinary assignment and resource checks.

#### Scenario: A profile contains contributions and authored denials

- **WHEN** a contribution declares an allowed read action and the capture permits both the contribution ID and its action
- **THEN** the active worker can see and request it only within the native resource grant.
- **WHEN** an authored denial covers the ID or its action
- **THEN** the tool is unavailable to that profile and a direct execution request is refused, including after session recovery.

### Requirement: Native edits follow only symlinks contained in writable scope

Native writing tools SHALL permit symlink paths only when their resolved targets stay inside the current role's writable scope. Both the requested path and resolved target SHALL satisfy protected-control-path checks. Unknown, escaping or cyclic resolution SHALL be refused. This relaxation MUST NOT change evidence-file capture requirements.

#### Scenario: Apply edits through an internal symlink

- **WHEN** Apply edits through a symlink whose existing components and resolved target remain inside its owned worktree and outside protected control paths
- **THEN** native editing succeeds for an existing file or a new file beneath an existing linked directory

#### Scenario: Explore follows a link outside its assigned change

- **WHEN** Explore edits through a symlink resolving elsewhere in the same worktree but outside its assigned planning change
- **THEN** the native edit is refused before mutation

#### Scenario: Alias reaches protected or external content

- **WHEN** a native edit resolves outside the permitted root, reaches `.git` or `.opencode`, or cannot establish a safe target
- **THEN** the edit is refused without changing the target
- **AND** native move or patch operations apply the same decision to every affected source and destination

#### Scenario: Evidence capture encounters a symlink

- **WHEN** a worker submits a screenshot or trace through an alias disallowed by existing evidence capture rules
- **THEN** capture retains its existing refusal even if an equivalent source-edit alias would be permitted

### Requirement: Guard refusals identify the restriction and valid recovery

Managed guard refusals SHALL provide a stable reason code, a safe explanation and a valid next action through the existing tool or permission response. They SHALL distinguish role/tool restrictions, stale assignment, path containment, changed accepted output and incompatible retained policy. Diagnostics MUST NOT reveal credentials or unrelated assignments or advise bypassing a guard.

#### Scenario: Worker invokes a forbidden management tool

- **WHEN** a worker attempts a management operation outside its role
- **THEN** the refusal identifies the role restriction and directs it to the existing worker reporting route
- **AND** repeating the call under another tool spelling is not offered as recovery

#### Scenario: Worker session no longer owns the assignment

- **WHEN** a stopped or replaced session invokes a tool or submits a report
- **THEN** its refusal distinguishes stale ownership from an unavailable tool and directs controller reconciliation
- **AND** no replacement session is created or prompted by the refusal

#### Scenario: Refused report is retried after response loss

- **WHEN** a worker retries the same report identity after the refusal response was lost
- **THEN** the same reason and recovery action remain available through the existing durable report response
- **AND** no mutating report action is executed twice

### Requirement: Broader sandbox permissions respect retained admission authority

Fresh admissions SHALL capture the current role policy while preserving explicit authored denials. Retained prompts, permissions and policy evidence MUST NOT be silently rewritten to grant broader access. Incompatible captures SHALL remain inspectable with explicit fresh-admission recovery. Uncertain admissions MUST be reconciled before a new turn is submitted.

#### Scenario: Upgrade encounters an already admitted prompt

- **WHEN** a broader worker policy is installed while a retained prompt is admitted or its admission outcome is uncertain
- **THEN** recovery observes the original native admission and preserves its captured identity and permissions
- **AND** incompatibility is reported with a valid explicit new-turn action instead of replaying the original prompt

#### Scenario: Authored denial predates the broader policy

- **WHEN** a deliberate fresh turn uses a retained profile containing an explicit shell or tool denial authored under the earlier baseline
- **THEN** the effective permissions retain that denial even if the baseline rule count or order changed
- **AND** the current policy and fresh prompt identity are captured without relabeling earlier evidence

#### Scenario: Actor image lacks required acceptance protection

- **WHEN** a proposed expanded-shell admission targets an actor image that cannot validate the relevant role's accepted output
- **THEN** admission refuses broader access with a concrete image/protocol repair action
- **AND** the controller does not silently upgrade an existing actor or rely on worker instructions as the missing protection

### Requirement: Contributors can discover guard ownership and verification

The repository SHALL provide a contributor-only guard-policy skill discoverable from its development instructions. It SHALL map role permissions, actor enforcement, assignment authority, output validation and diagnostic-turn limits to their owners and relevant tests. It MUST NOT become bundled worker guidance or a new runtime admission prerequisite.

#### Scenario: Implementation agent changes a guard

- **WHEN** a contributor follows the repository's guard-policy guidance
- **THEN** it can locate the authoritative policy, affected enforcement and instruction sources, and focused positive and negative checks
- **AND** the guidance explains preserved controller boundaries without copying the full runtime procedure

#### Scenario: Worker inventory is inspected after adding contributor guidance

- **WHEN** a worker starts in a managed repository
- **THEN** the contributor-only guard-policy skill is not added to its bundled inventory or required skills

### Requirement: Require explicit agent catalog and isolated startup profile loading

Configured execution creation SHALL require the agent catalog dependency explicitly without silent legacy fallbacks. Plugin startup profile registration SHALL isolate corrupt or incompatible retained context records as diagnostics without failing plugin activation for valid work.

#### Scenario: Configured execution is constructed without an agent catalog

- **WHEN** a caller constructs a configured execution without supplying the agent catalog service
- **THEN** the requirement is enforced at the typed service boundary rather than falling back to legacy selection

#### Scenario: One retained context record is corrupt at startup

- **WHEN** the plugin activates in a location where a single retained context record is unreadable or incompatible
- **THEN** startup isolates that record as a diagnostic and completes plugin registration for valid work
