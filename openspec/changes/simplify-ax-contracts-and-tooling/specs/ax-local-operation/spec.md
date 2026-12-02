# AX local tooling and recovery

## ADDED Requirements

### Requirement: Agree on enrollment and qualification input validity

Enrollment and qualification SHALL apply one contract to public provider settings, control/preview ports, release selection and access declarations. Unsupported inputs SHALL be rejected before enrollment mutates resources or publishes private material. Enrollment acceptance MUST NOT imply readiness or replace live qualification of the actual installation.

#### Scenario: An unsupported provider port is supplied

- **WHEN** public provider settings use an explicit non-default HTTPS port such as `https://provider.test:8443/v1`
- **THEN** enrollment and qualification both reject the settings, with enrollment making no external changes or private-material publication

#### Scenario: Supported public provider settings are supplied

- **WHEN** settings use a supported HTTPS origin, placeholder credentials and compatible public model configuration
- **THEN** both entrypoints accept their static shape while actual readiness still requires observations and applicable native qualification

#### Scenario: Nested credentials or conflicting ports are supplied

- **WHEN** public configuration contains credential-bearing nested values, conflicting forwarding ports or a reserved preview/control port
- **THEN** the relevant entrypoints consistently reject the invalid input before enrollment writes without echoing private values

#### Scenario: Enrollment declarations do not match the supported contract

- **WHEN** intended access declarations omit required inputs, duplicate identities or exceed supported bounds
- **THEN** enrollment rejects them before publication and qualification refuses the same malformed shape instead of discovering it only after installation changes

### Requirement: Recover interrupted application enrollment

Enrollment SHALL retain operation intent before external publication and reconcile uncertain completion against that intent, the installation and the expected definition. A matching original resource SHALL be reused without duplicate creation or key rotation. Missing ownership proof, conflicting content or a changed captured UID MUST block publication and preserve existing resources.

#### Scenario: Creation succeeds before enrollment records its receipt

- **WHEN** a Kubernetes application resource is created and enrollment stops or loses its reply before retaining the resource receipt
- **THEN** a retry reconciles that creation under the original intent, records the observed original identity and proceeds without duplicate creation or deletion

#### Scenario: Shared memory profile creation is interrupted

- **WHEN** the native memory profile is created but enrollment is interrupted before recording its identity
- **THEN** a retry reconciles the intended original profile using the supported native ownership evidence without requiring owner-label support from the native profile or creating a replacement

#### Scenario: A captured resource is replaced

- **WHEN** a resource name has a different UID from the completed enrollment receipt
- **THEN** enrollment refuses before further publication and does not adopt the replacement merely because its owner or definition looks compatible

#### Scenario: A pending resource cannot be identified safely

- **WHEN** reconciliation cannot prove that an observed resource matches its retained creation intent or observes conflicting content
- **THEN** it preserves the resource, reports the unresolved operation and required operator action, and grants no qualification or automatic replacement

#### Scenario: Related receipt publication is interrupted

- **WHEN** enrollment stops between externally observed creation and publication of its private configuration or resource receipts
- **THEN** retry detects the incomplete operation and recovers or reports it without treating partial configuration as completed setup

#### Scenario: A native access update loses its reply

- **WHEN** enrollment loses a reply or stops after changing native ingress, viewer access or AX isolation declarations
- **THEN** retry observes the intended original postcondition before any further mutation, preserves independent native grants, and does not blindly replay a potentially applied update

### Requirement: Validate the complete owned gateway configuration

Gateway setup SHALL validate all relied-upon operative fields of existing owned resources before mutation. Persistence, credential sources, mounts, process/security settings, service routing and network policy MUST match the approved definition. Only documented server defaults and intentional operational differences SHALL be ignored. Labels, image and arguments alone MUST NOT establish compatibility.

#### Scenario: Persistent login storage is replaced

- **WHEN** an existing gateway uses temporary storage or a different claim or mount for its writable login
- **THEN** preparation refuses before creating, changing or starting gateway resources and preserves existing login and backups

#### Scenario: Credential configuration changes

- **WHEN** an existing gateway references different credential Secrets, environment values or TLS sources
- **THEN** preparation reports incompatible configuration without publishing new credentials, rotating keys or starting the changed gateway

#### Scenario: Service or isolation configuration changes

- **WHEN** an owned gateway Service selector, port or relied-upon network policy differs from its approved definition
- **THEN** preparation refuses before mutation rather than accepting the resource on owner labels alone

#### Scenario: Existing configuration differs only operationally

- **WHEN** an existing gateway has matching operative configuration and only supported readiness, server-default or explicitly permitted quiesced/running-state differences
- **THEN** preparation reuses it without changing login state or issued keys and without treating unsupported drift as an operational difference

### Requirement: Run Abra tooling without Abra-owned Python

Abra's runtime, operator commands, acceptance runner and tests SHALL use repository-owned TypeScript/JavaScript implementations without a host Python interpreter or copied Python helper. Existing command purposes SHALL remain available. Upstream service implementations, their documented login entrypoints and native-addon build dependencies SHALL remain outside this language-removal contract.

#### Scenario: An operator uses the supported AX commands

- **WHEN** the operator invokes enrollment, worker publication, gateway management, qualification or disposable acceptance with their documented inputs
- **THEN** the commands retain their existing purpose, useful structured output and failure exit status without launching an Abra-owned Python program

#### Scenario: A runtime renews controller credentials

- **WHEN** current scoped controller material needs renewal or recovers from interrupted publication
- **THEN** renewal verifies the captured principal and installation, validates token audience/expiry and matching certificate material, and publishes recoverable private material without admin or model Secret access

#### Scenario: Concurrent renewal encounters an outage or process death

- **WHEN** processes concurrently renew credentials and an issuer fails, material expires or a lock owner dies
- **THEN** kernel locking prevents concurrent publication, durable health/backoff retains the failure classification, last valid material is preserved, and an eligible subsequent process can recover

#### Scenario: Subscription login needs an operator

- **WHEN** explicit subscription login is required
- **THEN** the command delegates authentication to the pinned upstream service's documented interactive entrypoint without implementing OAuth or refresh in Abra or requiring Python on the operator host

### Requirement: Clean only owned native acceptance processes

Native acceptance cleanup SHALL retain stable process identity while checking ownership and signaling, cover owned descendants that outlive their immediate parent, and confirm exit before reporting success. Timeout and interruption SHALL retain sanitized failure/cleanup evidence. Unverified process identity or cleanup MUST produce an incomplete result; reusable numeric PIDs alone MUST NOT authorize signaling.

#### Scenario: A nested child survives a failed command

- **WHEN** a command exits or times out while its owned nested or reparented child remains live
- **THEN** cleanup terminates and confirms the owned child while leaving an unrelated sentinel process running

#### Scenario: A candidate exits during ownership inspection

- **WHEN** a candidate process exits between ownership inspection and signal delivery and its numeric PID is reused
- **THEN** cleanup does not signal the unrelated successor or report the old process handle as a live owned process

#### Scenario: Native acceptance receives termination

- **WHEN** the runner receives a supported interruption during setup or a native case
- **THEN** it retains a failed summary, bounded command outcomes and owned-cleanup results outside private state without exposing credentials

#### Scenario: Safe cleanup support is unavailable

- **WHEN** the host cannot provide stable process identity or required native cleanup operations
- **THEN** acceptance reports the missing prerequisite before allocating a cluster, transferring gateway state or launching test commands and never falls back to unsafe PID signaling

#### Scenario: Current gateway state cannot be returned

- **WHEN** a failed acceptance run cannot confirm return of the latest transferred subscription state
- **THEN** cleanup preserves its private recovery state and required owned cluster resources, records incomplete cleanup and does not revive an obsolete token writer
