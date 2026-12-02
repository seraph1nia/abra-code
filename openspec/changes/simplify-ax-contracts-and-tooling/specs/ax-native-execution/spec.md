# AX execution contract cleanup

## ADDED Requirements

### Requirement: Bind Task recovery to its original workload

Task creation SHALL retain an explicit workload bound to its operation and launch evidence. Provisioning recovery SHALL verify the requested workload against that evidence before returning a resource or granting access. Writer and command-only workloads MUST NOT be interchangeable, even when their other operation inputs match.

#### Scenario: Command recovery encounters a writer

- **WHEN** an existing writer Task is requested as command-only work with otherwise identical operation inputs
- **THEN** recovery refuses before resource reuse, resume or worker access, creates no replacement, and preserves the original Task and evidence

#### Scenario: Writer recovery encounters command-only work

- **WHEN** an existing command-only Task is requested as writer work with otherwise identical operation inputs
- **THEN** recovery refuses without adding model providers, changing its Gateway, admitting input or allocating another Task

#### Scenario: The original workload recovers after a lost reply

- **WHEN** creation may have completed and recovery requests the same workload and immutable inputs
- **THEN** it observes the original Task and actor, retains the original grant and custody, and does not replay the creation merely because its reply was lost

#### Scenario: A workload receipt is missing or changed

- **WHEN** retained workload or launch evidence is absent, unsupported or inconsistent with the observed Task
- **THEN** access remains unavailable with a bounded identity diagnostic and no workload is inferred from current defaults

### Requirement: Qualify the managed launch contract

Qualification SHALL exercise the same worker launch semantics used by managed provisioning for the selected workload. Workspace inheritance, commands, environment, provider placeholders, Gateway selection and immutable launch identity SHALL agree. Probe-specific identities and permissions MUST NOT grant production authority or bypass qualification on normal creation.

#### Scenario: Writer launch behavior changes

- **WHEN** the worker startup command or environment construction changes
- **THEN** qualification and managed creation observe the same updated launch semantics and each retains evidence for its own operation

#### Scenario: Command isolation is qualified

- **WHEN** qualification or managed provisioning creates command-only work
- **THEN** it uses only the captured command Gateway selection, including absence, and no writer provider configuration or model grant is inherited

#### Scenario: A managed Task is not qualified

- **WHEN** ordinary creation lacks applicable installation and workload qualification
- **THEN** it refuses before allocation even though operator qualification can allocate dedicated owned probe Tasks
