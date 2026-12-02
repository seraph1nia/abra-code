# Spec Delta

## ADDED Requirements

### Requirement: Enroll private endpoints for the host controller

Explicit enrollment SHALL bind the AX gRPC, Substrate API and actor-router destinations, expected peers, trust references and controller principal to the captured installation. The controller SHALL reach all three from the host without Kubernetes port-forward privileges. The AX entry SHALL require mutually authenticated TLS. Substrate API authentication and authenticated router CONNECT SHALL remain effective.

#### Scenario: An enrolled controller uses its normal routes

- **WHEN** a scoped controller qualifies a stock installation and executes a Task with runtime port-forward permission denied
- **THEN** AX operations, API evidence reads, worker connections and previews succeed over the enrolled endpoints and no runtime port-forward is opened or reused

#### Scenario: A caller outside the enrollment tries to use AX

- **WHEN** a worker, unrelated pod or host client without the enrolled client identity attempts the exposed AX endpoint or its plaintext backend
- **THEN** it cannot invoke an AX operation, including by bypassing the authenticated entry

#### Scenario: An endpoint points at a different installation

- **WHEN** the server presents the wrong identity or the observed installation differs from its enrollment even at the expected address
- **THEN** readiness reports a typed identity failure before submitting any Task mutation and retains existing custody evidence

#### Scenario: Connection or credential maintenance interrupts a run

- **WHEN** the controller restarts or its certificate rotates for the same installation
- **THEN** new connections authenticate with current credentials and resume observation of the original Task
- **AND** unavailable endpoints or expired delegation yield an actionable typed failure without a tunnel fallback, credential disclosure or automatic replay of a mutation

### Requirement: Cut over without replacing active resources

Port-only enrollment SHALL require explicit endpoint enrollment and fresh qualification before managed work proceeds. Re-enrollment SHALL reconcile owned infrastructure and preserve Task custody, active execution records, independent Studio resources and model credentials. Conflicting or partial changes MUST NOT publish readiness.

#### Scenario: Operator retries an interrupted cutover

- **WHEN** a port-only installation has retained work and endpoint enrollment is interrupted then retried
- **THEN** the operator can complete the cutover on the same installation without reallocating Tasks, resetting the work graph or rotating model keys
- **AND** incomplete or conflicting endpoints keep managed work gated with recovery guidance until the route set qualifies

#### Scenario: Native platform recovery reapplies stock policy

- **WHEN** an operator performs native maintenance on the dedicated trusted local installation
- **THEN** the operator quiesces Abra and excludes unrelated workloads and clients before recovery can restore broader ingress rules
- **AND** the isolated window remains in effect until restrictive ingress is restored and unauthorized-client probes pass
- **AND** routine admission resumes only after explicit restoration and fresh qualification against the same installation, with no silent policy repair
