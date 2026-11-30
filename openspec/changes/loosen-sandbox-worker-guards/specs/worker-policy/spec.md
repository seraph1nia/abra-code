# Worker policy delta

## MODIFIED Requirements

### Requirement: Preserve role boundaries and controller checkpoints

Explore SHALL edit only its assigned planning change through native file tools and SHALL have no delegation authority. All four worker roles SHALL have general native shell command access inside their assigned sandbox, subject to explicit authored denials and accepted scope. Review and Research SHALL retain read-only native repository editing permissions and role-specific report submission; browser screenshots SHALL use their assigned scratch evidence directory. Apply SHALL retain development shell and owned-worktree file editing under the documented trusted-process boundary, including local commits descended from its assigned base. The Supervisor SHALL retain central management authority without native implementation or shell tools. Workers MUST NOT authorize plans or merges, deliver changes, remove execution resources or close issues. Closing a worker's own named browser through the CLI SHALL NOT authorize removing native sessions, worktrees or execution resources. Inactive, replaced or wrong-role sessions MUST NOT acquire execution authority from retained context. Shell access MUST NOT be described as enforcing read-only actor filesystems; controller acceptance SHALL enforce role-specific output boundaries.

#### Scenario: Planning edit escapes through a path or move

- **WHEN** Explore attempts a native source edit, follows an escaping symlink or moves a file outside its assigned change
- **THEN** authorization rejects every affected path before native mutation
- **AND** planning output made through shell is separately rejected if it changes content outside the assigned change or changes the assigned source HEAD

#### Scenario: Historical worker submits a tool call

- **WHEN** a previously assigned session invokes a tool after another session owns the active role
- **THEN** the invocation is rejected even if the historical session retains valid context records

#### Scenario: Apply updates repository guidance

- **WHEN** the current Apply worker edits a repository `AGENTS.md` within its owned worktree and approved scope
- **THEN** native file tools permit the edit without granting controller authority
- **AND** native worktree containment, `.git` and `.opencode` protection, planning-only Explore writes and read-only Review/Research native edits remain effective

#### Scenario: Worker ownership checks agree across entry points

- **WHEN** a prompt, native tool call, context observation or worker report identifies a stopped, replaced, wrong-role or wrong-phase worker, or supplies a stale generation
- **THEN** the shared assignment policy rejects that operation at its existing validation point

#### Scenario: Worker requests delivery through a capability declaration

- **WHEN** a worker profile declares a required management or delivery tool
- **THEN** the prerequisite is rejected as outside the role policy and no controller checkpoint is bypassed

#### Scenario: Browser and investigation commands share sandbox shell access

- **WHEN** a freshly admitted Explore, Review or Research worker invokes agent-browser, ordinary Git inspection or an in-scope diagnostic script through its permitted native shell
- **THEN** command permissions allow each invocation without a browser-only command exception
- **AND** the role's native editing restrictions, explicit authored denials and management restrictions remain effective

#### Scenario: Browser access does not grant general development access

- **WHEN** Explore, Review or Research loads browser guidance under a retained browser-only admission or an explicit authored command denial
- **THEN** loading that guidance does not permit the unrelated command
- **AND** native editing and management restrictions remain effective, and broader defaults require an authorized fresh admission

#### Scenario: Apply makes local implementation commits

- **WHEN** Apply commits accepted implementation work locally and leaves additional in-scope working changes on a history descended from its assigned base
- **THEN** candidate submission preserves the local commits and includes the remaining changes
- **AND** adoption, approved-plan preservation, independent verification, Review and delivery authorization remain required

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

## ADDED Requirements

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
