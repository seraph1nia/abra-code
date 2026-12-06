# Spec Delta

## ADDED Requirements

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
