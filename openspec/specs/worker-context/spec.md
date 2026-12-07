# worker-context Specification

## Purpose

Make each managed worker's supplied context and required capabilities explicit, inspectable and recoverable when it operates in another repository's worktree.

## Requirements

### Requirement: Assemble an explicit worker assignment context

For every new managed worker prompt admission, the system SHALL assemble context identifying the issue, execution, generation, role, owned worktree, retained base, workflow policy, applicable accepted scope or planning references, role guidance, selected definition, native agent/model and relevant retained decisions. It SHALL identify relevant repository instruction and artifact references and required skills/tools with their provenance. Workers SHALL remain independent sessions; the system MUST NOT implicitly copy the Supervisor conversation, all central skills, or the capabilities of another harness. Existing project instructions and configuration MUST NOT be overwritten to propagate AbraCode context. New executions SHALL use package-owned role profiles by default; explicit native profile overrides and historical execution selections SHALL remain effective.

#### Scenario: Worker starts in another repository

- **WHEN** a managed worker starts in a target repository whose native registry lacks the centrally named role
- **THEN** the package registers the selected managed worker profile at its owned location and supplies explicit assignment context without copying central agent files into the target repository
- **AND** an explicit native agent override retains its own native instructions plus the selected definition's managed guidance and requirements

#### Scenario: Research and lightweight work have no OpenSpec change

- **WHEN** context is assembled for research-only or lightweight-fix work
- **THEN** it references the retained short contract without inventing OpenSpec artifact prerequisites or implementation tasks

#### Scenario: Project instructions are present

- **WHEN** the target worktree contains repository instructions and locally discoverable skills
- **THEN** AbraCode preserves them, identifies relevant references and does not present the Supervisor's instructions as the target project's conventions

### Requirement: Retain supplied context before uncertain submission

The system SHALL persist the assembled AbraCode context and its versioned identity before submitting a new native worker prompt, bound to the execution generation, role, session intent or session, and prompt identity. New contexts SHALL include the serializable prepared native profile, definition identity/revision, captured context fragments and resolved guidance/skill/tool evidence. An uncertain-submission retry SHALL inspect native inbox/transcript evidence first and SHALL reuse the retained prompt identity and supplied context when resubmission is necessary. A deliberate new turn SHALL receive a new context identity. Historical or legacy admissions without retained manifests SHALL remain readable and be reported as lacking captured provenance; the system MUST NOT fabricate their original context.

#### Scenario: Submission succeeds but its response is lost

- **WHEN** the native inbox already contains the retained prompt after a service restart
- **THEN** recovery recognizes the admission without submitting another prompt or replacing its context with current file contents

#### Scenario: Submission was not admitted and context sources changed

- **WHEN** a retained prompt is absent from native evidence and role guidance or issue text changed after its context was persisted
- **THEN** recovery reuses its retained supplied context or reports an explicit policy incompatibility rather than silently rebuilding a different prompt under the old identity

#### Scenario: Existing execution predates context capture

- **WHEN** diagnostics reads a historical execution without a context manifest
- **THEN** it preserves the execution and labels context provenance unavailable without reconstructing an authoritative manifest from current files

#### Scenario: Prepared context predates the installed definition

- **WHEN** a supported prepared payload is restored after instruction sources or catalog defaults changed
- **THEN** its original profile, fragments, guidance, skills, native agent/model and prompt identity remain authoritative
- **AND** recovery does not relabel current instructions as the original captured definition

### Requirement: Resolve required skills at the worker location

Required skills SHALL resolve against the assigned worktree's native skill inventory, including deliberately registered portable OpenCrew skills. The system SHALL verify that each required skill has usable content and a supported loading route before new admission. A missing, ambiguous or unreadable requirement SHALL name the worker location, requirement source and clearing action. Central-only discoverability MUST NOT count as worker availability, and resolution MUST NOT automatically install skills, search unrelated homes or copy instruction files into managed repositories. Availability SHALL remain distinct from confirmed skill loading.

#### Scenario: Required skill exists only centrally

- **WHEN** a configured skill is available in the Supervisor location but absent from the worker's native inventory
- **THEN** new admission is blocked with a location-specific diagnostic and owned resources remain retained

#### Scenario: Portable execution guidance is registered

- **WHEN** a full-spec worker requires the portable OpenCrew execution skill and that skill is registered with usable content at its worktree location
- **THEN** the requirement resolves without copying a skill into the target repository or loading unrelated orchestration procedures

#### Scenario: Available skill has not been invoked

- **WHEN** diagnostics observes a resolved skill without native evidence that the worker loaded it
- **THEN** it reports the skill as available and does not claim its instructions were consumed

### Requirement: Validate actual tools before a managed model request

Before a managed worker's provider request, the system SHALL validate every required tool group against the actual model-visible tool set after native model shaping and OpenCrew role filtering. Failure SHALL stop that request before the provider call, retain a bounded capability diagnostic and leave the assignment and controller gates unchanged. Inventory or configuration checks alone MUST NOT be presented as proof of effective tool availability.

#### Scenario: Allowed required tool is unavailable

- **WHEN** a tool group is permitted by the role but none of its alternatives is present in the effective request
- **THEN** the model request is refused and diagnostics identifies the unsatisfied group and observed available tools

#### Scenario: Native tool shaping supplies patch

- **WHEN** a GPT-family writing request contains patch instead of edit/write and patch satisfies the editing group
- **THEN** validation succeeds without restoring removed tools or broadening permissions

### Requirement: Expose bounded context diagnostics without creating authority

The existing worker diagnostics tool SHALL report context identity and provenance, role/policy identity, effective agent/model selection, relevant instruction/artifact references, required skill/tool resolution, request-time tool observations with freshness, and concrete blockers. A failure before native session creation SHALL remain inspectable by issue and role. Diagnostics SHALL distinguish retained supplied context, current inventory and observed native context; it MUST NOT claim to reproduce all native system instructions or current model memory. Responses MUST remain bounded and MUST NOT expose raw environments, credentials or provider response bodies. Reads MUST NOT authorize, resume or mutate work.

#### Scenario: Skill validation fails before session creation

- **WHEN** an issue has a retained required-skill failure and no worker session yet
- **THEN** diagnostics still shows the role, location, missing skill and clearing action rather than returning only an empty session list

#### Scenario: Worktree has retired

- **WHEN** diagnostics inspects retained context after worktree retirement or native inventory is unavailable
- **THEN** retained provenance remains readable and current availability is marked unavailable rather than inferred from old observations

#### Scenario: User inspects context

- **WHEN** an operator reads context diagnostics with an unresolved approval or capability blocker
- **THEN** the read preserves the blocker and grants no execution or checkpoint authority

### Requirement: Coding admissions retain role-relevant engineering guidance

For new full-openspec and lightweight-fix worker prompt admissions, the system SHALL select a documented set of bundled engineering skill prerequisites appropriate to the role, combine them with existing workflow and configured prerequisites, and retain their native identities, content digests, selection source and conditional loading guidance through the existing captured context. Explore SHALL receive design, domain modeling and verification planning guidance; Apply SHALL receive design, domain modeling, diagnosis, verification and blast-radius guidance; Review SHALL receive design, verification and blast-radius assessment guidance. Research-only SHALL retain its existing prerequisites without requiring coding skills, recipes or repository checks. Skill selection MUST NOT widen role permissions or require all available procedures to run on every task.

#### Scenario: Lightweight Apply starts without OpenSpec

- **WHEN** a new lightweight Apply prompt is admitted
- **THEN** its coding skill prerequisites resolve at the assigned worker location alongside configured requirements
- **AND** its guidance uses the short contract without adding OpenSpec planning prerequisites

#### Scenario: A selected portable skill is unavailable

- **WHEN** a new coding admission cannot uniquely resolve one of its role-selected engineering skills
- **THEN** admission reports the missing or ambiguous skill, worker location and prerequisite source through the existing capability diagnostic without widening permissions or automatically installing it

#### Scenario: Existing captured admission predates the suite

- **WHEN** recovery inspects or retries a retained prompt whose captured requirements do not include the engineering suite
- **THEN** it preserves that prompt's captured requirements and guidance rather than retroactively adding new role defaults under the same prompt identity
- **AND** ordinary current permission-policy compatibility and native admission reconciliation still apply

#### Scenario: Deliberate new turn follows an upgrade

- **WHEN** the controller authorizes a fresh coding turn with a new prompt identity
- **THEN** its newly captured context selects the current role-relevant engineering defaults

#### Scenario: Skill availability is inspected

- **WHEN** diagnostics shows a resolved engineering skill without native invocation evidence
- **THEN** it continues to identify loading as unobserved and does not claim that the procedure ran or its behavioral proof passed

### Requirement: Assignment providers are not request hooks

The system SHALL prepare definition context once per assignment and retain the result before admission. Request hooks SHALL consume captured fragments and filter effective tools without rerunning providers. Concurrent preparation or uncertain recovery MUST NOT repeat a provider under an existing assignment identity. Interrupted preparation without a complete capture SHALL remain unadmitted and require an explicit fresh assignment before provider execution can repeat.

#### Scenario: Several model requests use one assignment

- **WHEN** a captured worker assignment makes multiple provider requests or restarts
- **THEN** each receives the same captured named fragments and the definition context provider has run once for that assignment

#### Scenario: Preparation is interrupted before capture

- **WHEN** preparation starts but is interrupted before the prepared payload is durably complete
- **THEN** no worker prompt is submitted and recovery reports incomplete preparation rather than automatically invoking the provider again under that identity
- **AND** ordinary controller recovery can authorize a fresh assignment without changing lifecycle gates

### Requirement: Restore captured profiles before inventory validation

Recovery SHALL register the exact captured managed native profile at its owned worker location before checking new-admission inventory. A supported captured profile MUST NOT be reconstructed from current instruction sources. Already admitted prompts SHALL retain native evidence-first reconciliation without duplicate submission. Unavailable or incompatible captured contributions SHALL produce a concrete blocker rather than silently substituting a current definition.

#### Scenario: Native registry was rebuilt after restart

- **WHEN** an unadmitted retained assignment references a captured profile absent from the rebuilt native registry
- **THEN** registration restores the captured revision before inventory validation and any necessary same-ID submission uses the original payload

#### Scenario: Captured custom tool implementation is unavailable

- **WHEN** a captured definition requires a contribution whose compatible implementation is no longer supplied
- **THEN** admission is blocked with the contribution identity and clearing action without another provider invocation or substituted handler

### Requirement: Managed instructions are delivered exactly once

Package-owned native profiles SHALL supply static definition instructions once. Assignment hooks SHALL add only captured assignment fragments and any managed guidance not already supplied by that profile. Explicit external native overrides SHALL keep their native instructions and receive the selected definition's managed guidance once. Instruction delivery MUST NOT remove repository instructions or preload an available-only skill.

#### Scenario: Worker uses its bundled native profile

- **WHEN** a model request is formed for a package-managed worker
- **THEN** the effective system contains one copy of its static role instructions and one copy of each captured assignment fragment

#### Scenario: External native override is selected

- **WHEN** the worker uses an explicit external profile with its own system instructions
- **THEN** those instructions are preserved alongside one copy of the selected managed definition guidance and captured fragments

### Requirement: Decode historical contexts without retroactive adoption

Supported prior context records SHALL remain readable with original agent, model, guidance, skills, prompt ID and provenance. Executions captured before definition selection SHALL preserve historical selection rules for all later role admissions until a deliberate new execution. Absence of new fields MUST NOT silently opt historical work into package defaults.

#### Scenario: Legacy execution reaches a later phase

- **WHEN** an execution lacking definition-selection capture advances to Apply after upgrade
- **THEN** it uses its historical native-agent/model selection rather than adopting the new bundled default
- **AND** current policy compatibility and existing checkpoints remain enforced

#### Scenario: New execution follows upgrade

- **WHEN** the controller deliberately creates a new execution after upgrade
- **THEN** it captures the current definition selection and package-default native profile unless an explicit override is configured

### Requirement: Distinguish unavailable preparation from an uncertain provider attempt

Fresh preparation for a captured definition SHALL establish its required catalog before recording an attempt. Only the owner of the durable start claim may invoke the provider. Recovery SHALL validate the recorded assignment and stage before deciding whether to return a completed capture or report uncertainty.

#### Scenario: Catalog is unavailable before a new attempt

- **WHEN** a new preparation cannot acquire the required catalog
- **THEN** it reports an unavailable prerequisite, creates no started receipt and invokes no provider
- **AND** restoring the catalog permits the same assignment identity to be prepared once

#### Scenario: A valid receipt already exists

- **WHEN** preparation finds a matching complete capture or a matching start with no recorded completion
- **THEN** recovery can reuse the complete capture without consulting a live catalog, while an existing start remains uncertain and unadmitted
- **AND** neither path invokes the provider again under that identity

#### Scenario: A completed receipt lacks its payload

- **WHEN** the stored receipt claims completion but its prepared payload is absent or its assignment binding is invalid
- **THEN** recovery preserves the receipt, reports corrupt or conflicting evidence and refuses automatic provider invocation

### Requirement: Distinguish applicable decisions from historical answers

A fresh assignment SHALL identify the accepted contract and applicable decisions with their scope and generation. A carried-forward answer SHALL identify its origin and applicability to the current contract. Conflicting or superseded history SHALL stay inspectable without being presented as current instructions. Exact retries SHALL retain their original captured inputs.

#### Scenario: A revised contract changes an earlier answer

- **WHEN** generations one and two answer the same question differently and a new Apply starts for generation two
- **THEN** the assignment identifies the governing answer and its provenance
- **AND** if the conflict cannot be resolved from the accepted contract and recorded decisions, the ambiguity is surfaced before dependent work proceeds

#### Scenario: Retry an already admitted message

- **WHEN** recovery reconciles an existing request after a new decision or a prompt-format change
- **THEN** its captured text, request identity, admission and response obligations keep their original meaning
- **AND** fresh lightweight and research assignments refer to their short contracts and applicable evidence without full-spec authoring instructions
