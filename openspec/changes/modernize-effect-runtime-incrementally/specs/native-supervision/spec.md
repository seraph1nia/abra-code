# Spec Delta

## ADDED Requirements

### Requirement: Observe resource pressure without changing authority

Operational measurements SHALL expose bounded AX acquisition and operation duration, diagram queue wait and admission outcomes, connection reuse and credential renewal outcomes. Metric labels SHALL use finite categories rather than resource, user or session identities. Correlated diagnostics SHALL remain safe and measurements MUST NOT authorize retries, release custody or reset meaningful progress.

#### Scenario: Diagram work waits for a slot

- **WHEN** accepted diagram work waits, starts, expires or is refused
- **THEN** measurements distinguish queue wait and its classified outcome without including diagram source or document identity in metric labels

#### Scenario: Credential renewal fails

- **WHEN** renewal fails while prior credential state remains retained
- **THEN** diagnostics expose a bounded classification without token material, and current credential evidence still determines access

#### Scenario: Resources are repeatedly acquired and released

- **WHEN** many different assignments acquire, reuse and close connections
- **THEN** measurement categories remain bounded and any live-resource measurement returns to its correct state after release

### Requirement: Trace composed failures with retained correlation

Composed operations SHALL retain applicable issue, execution, generation and operation correlation through acquisition, cancellation and cleanup. A trace or progress-display failure MUST NOT replace a durable operation outcome or trigger another external effect solely to repair diagnostics.

#### Scenario: An operation fails while cleanup also fails

- **WHEN** a correlated operation ends with an expected failure and a cleanup defect
- **THEN** its safe diagnostics retain the relevant correlation and distinct failure meanings while durable evidence remains unchanged

#### Scenario: Progress delivery fails after completion

- **WHEN** an external operation succeeds but its progress or trace delivery fails
- **THEN** its retained success remains authoritative and that external operation is not repeated to recreate the display
