# application-configuration Specification

## Purpose

Give AbraCode one explicit, validated configuration contract whose effective model and application settings can be understood without editing generated host files or exposing private runtime data.

## Requirements

### Requirement: Keep user configuration separate from tracked examples and runtime files

AbraCode SHALL read its personal settings from `abracode.yaml` in the installation root by default, with an explicit documented path override. The repository SHALL track `abracode.example.yaml`, its configuration schema, application defaults and accompanying skills. Exact root ignore entries SHALL exclude the actual default personal configuration and `.abracode/` runtime directory while leaving examples, schemas and required source assets trackable. Provider secrets SHALL use native credential storage or environment variables and MUST NOT be required in the YAML.

#### Scenario: User prepares a public clone for personal use

- **WHEN** a user copies and edits the example and runs AbraCode
- **THEN** the actual default configuration and generated runtime contents are ignored while the example, schema and skills remain trackable

#### Scenario: User selects another configuration file

- **WHEN** the documented path override selects a configuration
- **THEN** startup, validation, inspection and repository configuration writes consistently use that file and identify its resolved path without dumping its contents

### Requirement: Validate a versioned configuration before startup side effects

The configuration SHALL declare a supported schema version and SHALL reject malformed YAML, duplicate keys, unknown settings at owned object boundaries, invalid values, duplicate repository identities and missing required settings with bounded field-specific diagnostics. Application defaults SHALL be deterministic and documented. A missing configuration or default model SHALL produce setup guidance rather than silently selecting a provider/model. Invalid configuration MUST NOT start the service, initialize a work database or change repository registrations.

#### Scenario: Setting contains a typo

- **WHEN** a user supplies an unknown setting or a duplicate YAML key
- **THEN** validation fails with the offending path or location and no startup side effect occurs

#### Scenario: User starts without a default model

- **WHEN** configuration is absent or lacks the required default provider/model
- **THEN** startup explains the example and required selection instead of inheriting a machine-global model

#### Scenario: Configuration version is unknown

- **WHEN** the version is unsupported
- **THEN** startup and validation refuse it without interpreting it as another version

### Requirement: Resolve model defaults and complete role overrides explicitly

One default provider/model selection SHALL be required. Optional complete selections SHALL override that default independently for Supervisor, Explore, Apply, Review and Research. Each selection SHALL include provider and model identity and SHALL optionally select a native reasoning variant. The effective selection and its source SHALL be inspectable per role. An override MUST NOT inherit a variant from a different model, silently fall back to another selection or use another conversation's model as a configuration source. Native inventory validation SHALL verify configured models, supported variants and role tool requirements before model work.

#### Scenario: Only Apply has an override

- **WHEN** the configuration specifies a default model and an Apply override
- **THEN** Supervisor, Explore, Review and Research resolve to the default and Apply resolves to its complete override

#### Scenario: Override omits reasoning variant

- **WHEN** an override selects a different provider/model without a variant
- **THEN** it uses that selected model's native default variant rather than the default selection's explicit variant

#### Scenario: Configured variant is unavailable

- **WHEN** live native inventory does not offer the chosen variant for a role's model
- **THEN** that selection is blocked with a role-specific diagnostic and no substitute is selected

### Requirement: Generate host configuration from the same resolved settings

AbraCode SHALL generate its required OpenCode configuration beneath `.abracode/` from the validated user settings and tracked application assets. All application-owned service/client entry points SHALL use that configuration and the same resolved installation root. The generated configuration SHALL define Abra as the central agent and preserve enforced role permissions. Routine user setup MUST NOT require editing a second tracked host file or embedding personal provider/model choices in tracked source.

#### Scenario: User changes the Supervisor model override

- **WHEN** the user follows the documented configuration-apply/restart procedure
- **THEN** Abra's configured model and generated host settings reflect the same resolved selection

#### Scenario: User edits generated host configuration directly

- **WHEN** the next normal generation occurs
- **THEN** application settings are regenerated from the authoritative user configuration and documentation identifies the generated file as disposable

### Requirement: Provide read-only configuration validation and inspection

Documented commands SHALL validate configuration and display effective settings with default/override provenance, selected config path and resolved runtime paths. They SHALL support a machine-readable result and a nonzero exit for invalid configuration. These commands MUST NOT start services, initialize or migrate databases, clone/fetch repositories, execute project checks, install tools or call model providers. Environment diagnostics SHALL separately label checks that are unavailable without a running service or credentials rather than treating static validation as live proof. Sensitive environment values and command secrets MUST NOT appear in displayed settings.

#### Scenario: User validates on an offline machine

- **WHEN** the dependencies are installed and the user runs static validation without a service or network
- **THEN** structural validation completes without runtime mutation and explicitly leaves live model/provider readiness unverified

#### Scenario: User inspects effective models

- **WHEN** the user requests effective configuration
- **THEN** all five roles show their resolved selections and provenance without exposing credentials

### Requirement: Preserve captured execution settings across config changes

New work SHALL capture the resolved role selections and applicable repository policies before admitting workers. Configuration edits and service restart SHALL affect subsequent work without silently replacing the selected models, permissions, accepted scope or authorization policy of an active execution. Deliberate changes to active work SHALL use the existing controller change/recovery route, and uncertain admission SHALL retain its original prompt/context identity.

#### Scenario: Configuration changes between Explore and Apply

- **WHEN** a user edits a model override while an execution is already active
- **THEN** that execution's later role admissions retain its captured selections and newly created work uses the new configuration

#### Scenario: Service restarts after uncertain submission

- **WHEN** a captured worker admission may already have succeeded and configuration has changed
- **THEN** recovery checks retained native evidence and does not rebuild or replay the admission using the new configuration

### Requirement: Resolve task model selections and declarative dispatch profiles

Tasks SHALL support complete per-role model selections and named declarative profiles bound to a worker role and complete native model selection. For a role, precedence SHALL be explicit task selection, task-selected role profile, repository dispatch selection/profile, role override, then required default model. Contradictory selections at one level and mismatched role profiles SHALL be rejected. Existing complete model/variant validation and no-silent-substitution behavior SHALL apply. The resolved per-role selections and provenance SHALL be captured before execution and SHALL NOT drift after configuration changes or restart; explicit controller recovery remains required to change active work.

#### Scenario: Task overrides project model

- **WHEN** a task explicitly selects an Apply model and the project has an Apply dispatch profile
- **THEN** the captured Apply selection uses the task choice and identifies its provenance while other roles resolve independently

#### Scenario: Selected profile has the wrong role

- **WHEN** an Apply selection names a Research-only profile
- **THEN** validation refuses it without starting a session or broadening role permissions

#### Scenario: Selected model is unavailable

- **WHEN** the captured model or variant is absent from the worker location's native inventory
- **THEN** admission reports a concrete blocker and does not silently select another model

#### Scenario: Existing configuration has no dispatch settings

- **WHEN** a legacy installation upgrades without task selections or profiles
- **THEN** existing default/role resolution and captured execution selections remain unchanged

### Requirement: Compose bounded operational supervision postures

Configuration SHALL support optional manual, attended-automatic and unattended operational postures composed from existing scheduling and finite supervision policies. Omission SHALL preserve existing effective settings. An explicit posture and legacy flags SHALL resolve deterministically or fail on conflict, with effective scheduling, budgets and notification behavior inspectable. Manual SHALL disable new automatic dispatch and optional diagnostic/repair admission while retaining safe observation and already authorized deterministic reconciliation. Attended-automatic SHALL dispatch eligible authorized work and surface meaningful decisions/deliverables. Unattended SHALL continue only within previously authorized scope and budgets, retain human-owned decisions for later attention and continue unrelated eligible work. No posture SHALL change approval ownership, scope, permissions or delivery gates, grant nonzero repair budgets, or resume paused work.

#### Scenario: Upgrade preserves conservative behavior

- **WHEN** the new posture is omitted from existing configuration
- **THEN** the prior automatic-scheduling and finite diagnostic/repair behavior is preserved

#### Scenario: Unattended work needs human approval

- **WHEN** unattended execution reaches a required human checkpoint
- **THEN** the decision remains durable and unapproved while independent authorized work continues

#### Scenario: Manual mode observes an accepted approval

- **WHEN** manual posture is selected and an already accepted exact-content approval permits deterministic reconciliation
- **THEN** existing guarded reconciliation can continue without granting new dispatch or diagnostic authority

### Requirement: Select definitions independently from native execution profiles

Worker configuration SHALL accept an optional definition selector defaulting to the bundled role definition. The existing agent selector SHALL remain an explicit native execution-profile override, not a definition selector. Both selections SHALL retain managed definition guidance, prerequisites and role restrictions. Unknown or role-incompatible definitions MUST fail explicitly without substitution.

#### Scenario: Configuration omits both selectors

- **WHEN** a new execution is captured with no worker definition or native agent override
- **THEN** each worker selects its bundled role definition and package-owned native profile

#### Scenario: Native override and specialist definition coexist

- **WHEN** configuration selects an additional compatible definition and an explicit native agent
- **THEN** the native agent remains the execution profile while the selected definition supplies managed guidance and prerequisites within the assigned role's limits

#### Scenario: Configured definition does not exist

- **WHEN** a worker selection names a definition absent from the programmatically supplied catalog
- **THEN** validation against that catalog reports the worker field and definition identity without loading a module or falling back to a bundled definition

### Requirement: Definition preferences do not replace configured model dispatch

Definition model preference SHALL be used only when no configured selection exists. Existing task, task-profile, repository, repository-profile, role-override and required-default model resolution SHALL retain its precedence, complete model/variant semantics and provenance. Worker creation and dispatch SHALL explicitly select the resolved session model instead of relying on native agent model inference.

#### Scenario: Definition prefers a different model

- **WHEN** a selected definition prefers one model and configured dispatch resolves another
- **THEN** the native worker uses the configured captured selection and diagnostics retains its existing selection source

#### Scenario: Direct programmable consumer has no configured model

- **WHEN** a consumer prepares a definition without a configured model selection
- **THEN** the definition's model preference can supply the prepared native preference without changing AbraCode's required default-model configuration

#### Scenario: Dispatch overrides remain complete

- **WHEN** task dispatch selects a model without a variant over a repository profile containing a variant
- **THEN** the selected task model uses its own native default variant without inheriting the repository variant or definition preference

### Requirement: Capture definition selection without changing active work

New execution snapshots SHALL capture per-role definition selection distinctly from native agent override and model dispatch. Supported older snapshots SHALL decode without adopting new defaults or rewriting historical selection. Configuration or catalog edits SHALL affect subsequent executions, not active captured work; deliberate replacement SHALL use existing controller routes and approval policy.

#### Scenario: Configuration changes between roles

- **WHEN** configuration selects another definition after Explore is captured
- **THEN** the execution's later role admissions retain its captured definition selections and new executions use the changed configuration

#### Scenario: Old snapshot omits definition fields

- **WHEN** restart loads a supported snapshot captured before programmable agents
- **THEN** it preserves the prior explicit-agent or historical native-default behavior until a deliberate new execution
- **AND** missing definition fields are not rewritten as evidence of earlier package selection

### Requirement: Generated configuration has one agent-definition owner

Host configuration generation SHALL use package-owned definitions or defer their complete native registration to the package adapter. It MUST NOT maintain separate Abra, lead or worker instruction bodies. Configuration schema generation, examples and static inspection SHALL explain both selectors without executing context providers or causing service side effects.

#### Scenario: Host configuration is regenerated

- **WHEN** normal generation runs from validated settings in a relocated installation
- **THEN** stable Abra/lead identity and explicit configured model selection are preserved without references to removed discovered role files or duplicated instructions

#### Scenario: User inspects configuration offline

- **WHEN** static schema validation or configuration inspection runs without a native service
- **THEN** selector structure and effective defaults are reported without provider execution, native registration or installation
- **AND** any catalog-dependent or live-inventory check not performed is identified as unverified
