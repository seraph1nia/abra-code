# ax-local-operation Specification

## Purpose

Run AbraCode on an upstream-managed local AX installation with stock Studio, while preserving managed worker continuity, credential boundaries and retained workflow evidence.

## Requirements

### Requirement: Delegate local platform installation and lifecycle to AX

The supported local platform SHALL use unmodified `ax local` installation, status, start, stop and delete operations. AX SHALL own its cluster, platform services, native worker pool and reconciliation. Abra MUST NOT maintain a parallel supported k3d bootstrap, independently deployed Substrate version or replacement platform lifecycle manager.

#### Scenario: An operator creates a local installation

- **WHEN** an operator follows the supported Linux installation procedure
- **THEN** native AX setup creates the platform and explicit Abra enrollment supplies application resources without deploying a second platform or requiring disposable acceptance state

#### Scenario: Native setup encounters existing resources

- **WHEN** setup encounters an existing local cluster, kubeconfig context or required registry
- **THEN** the procedure observes ownership and either reuses matching resources or reports the conflict without deleting or taking over unrelated resources

### Requirement: Follow the AX release and bundled Substrate combination

Supported releases SHALL identify AX, compatible Studio and the Substrate bundle shipped by that AX release. Abra SHALL qualify that combination and publish its limitations. Startup MUST NOT independently upgrade Substrate, patch upstream code or automatically update the platform. Missing newer Substrate fixes MUST NOT be represented as installed guarantees.

#### Scenario: The initial local release is installed

- **WHEN** the selected release is AX v0.4.0-rc.2
- **THEN** setup records its embedded Substrate v1.0.0, explicitly selects compatible Studio v0.4.0-rc.2, verifies published release provenance and documents the accepted v1.0.1 differences

#### Scenario: An operator adopts another AX release

- **WHEN** the AX release or relied-upon platform inputs change
- **THEN** the observed combination requires applicable qualification before new managed work and existing executions retain their captured resource evidence

### Requirement: Publish only the required Abra application configuration

Explicit enrollment SHALL publish or reuse an immutable Abra worker image reference, versioned shared memory profile/Workspace, model Gateway and scoped controller access using upstream interfaces. It SHALL use native pool and credential-provider facilities. Routine access MUST NOT receive model Secret reads or platform publishing authority. Real model keys MUST remain outside Task, Workspace and guest state.

#### Scenario: A writer uses the native worker pool

- **WHEN** a qualified writer or independent Review starts on the local installation
- **THEN** its AX Task inherits the approved memory Workspace and reaches its allowed provider through the standard Gateway without a duplicate worker pool or real keys in guest configuration

#### Scenario: A command verifier starts

- **WHEN** command-only verification is admitted
- **THEN** its captured Gateway selection, including absence, and provider restrictions govern access without inheriting the writer's model credentials

#### Scenario: Enrollment is repeated or interrupted

- **WHEN** enrollment encounters existing matching or conflicting application resources
- **THEN** it respectively retains identities and credentials or reports the conflict; it does not rotate existing model keys, replace active work or issue qualification for incomplete setup

#### Scenario: An independent Studio workload has native credential access

- **WHEN** a stock Studio Task using a labeled credential exists before Abra enrollment and native recovery
- **THEN** its approved default provider grant and credential remain usable afterward without rotation, while routine Abra access still cannot read the Secret

### Requirement: Use native Gateway injection for direct API providers

Provider API-key access SHALL use AX Gateway credential injection against approved HTTPS provider origins. This mode MUST operate without LiteLLM, k3d or an external Compose gateway. Real provider keys SHALL remain in the platform credential provider, outside worker state and repository configuration. Model/provider selection MUST remain explicit.

#### Scenario: An API-key workload runs without a subscription gateway

- **WHEN** a repository selects a qualified provider API endpoint and LiteLLM is not installed
- **THEN** its worker reaches the approved endpoint using native credential injection and the captured provider/model without an intermediary model proxy or guest API key

### Requirement: Provide subscription access through an ordinary in-cluster service

The primary local model-access setup SHALL use the operator's ChatGPT subscription through LiteLLM as a regular Deployment/Service in the AX cluster, outside worker Tasks. Workers SHALL reach its validated HTTPS origin through AX injection of a scoped proxy key. OAuth credentials and the master key MUST remain outside worker state. Service discovery MUST NOT require another cluster or external Docker bridge.

#### Scenario: A worker calls the subscription provider

- **WHEN** an authorized writer or Review requests its configured subscription model
- **THEN** the request passes through native egress and in-cluster Service discovery to LiteLLM with a model-scoped proxy key, while LiteLLM alone handles upstream login and refresh

#### Scenario: The operator installs the primary local setup

- **WHEN** the operator follows the normal model-access setup for this installation
- **THEN** it uses the operator's explicit ChatGPT device login and a model available to that subscription without requiring or silently selecting a separately billed provider API key

#### Scenario: A caller attempts to bypass the model-access boundary

- **WHEN** a worker uses an unapproved hostname, an invalid HTTPS identity or a route outside its captured access policy
- **THEN** access is refused without disabling TLS validation, exposing proxy credentials or silently substituting another provider

### Requirement: Retain current subscription authentication and proxy state

LiteLLM SHALL retain refreshable login state in private writable persistent storage and preserve issued proxy keys across pod and quiesced cluster restarts. One active proxy/token writer SHALL own each login during updates, cutover and recovery. Expired or revoked login SHALL produce explicit reauthentication guidance without automated interactive login or a silent provider switch.

#### Scenario: A refreshed login survives restart

- **WHEN** LiteLLM refreshes its upstream login and its pod or the quiesced local cluster restarts
- **THEN** it reuses the latest writable login state and existing scoped keys rather than restoring an obsolete initial seed or requiring a routine fresh login

#### Scenario: The upstream login requires human action

- **WHEN** the subscription login is revoked or can no longer refresh
- **THEN** model access reports the reauthentication requirement without exposing credentials, blocking on an unattended device-code prompt or changing the captured model/provider

#### Scenario: The previous gateway hands over its login

- **WHEN** the operator transfers a live subscription account from the old Compose gateway or replaces the proxy pod
- **THEN** the previous token writer is quiesced before its latest private state is transferred and the successor becomes active, with no simultaneous independent refresh-token copies

#### Scenario: The gateway is rolled out after token refresh

- **WHEN** a qualified LiteLLM image is deployed over the existing gateway
- **THEN** deployment replacement prevents overlapping proxy processes/workers using the login, retains current token and scoped-key state, and records the qualified image rather than silently updating it

### Requirement: Recover model access explicitly after cluster deletion

The operating procedure SHALL distinguish restart persistence from cluster deletion. It SHALL provide private export/restore of current subscription and proxy-key state outside the cluster, or deliberate fresh login/new keys. Recovery MUST NOT revive obsolete token seeds, run duplicate token writers or reuse prior cluster qualification and Task custody as authority for the recreated installation.

#### Scenario: A private gateway backup is restored

- **WHEN** an operator exports state after token refresh, deletes the cluster and restores that state into a new installation
- **THEN** the single restored gateway can use its retained login and scoped keys after applicable setup/qualification, while old executions remain bound to the deleted installation

#### Scenario: The cluster is deleted without a usable gateway backup

- **WHEN** the installation has lost its persistent subscription/key state
- **THEN** setup reports the required fresh login and key provisioning without claiming those credentials survived or silently sourcing them from another installation

### Requirement: Retire obsolete model-network infrastructure after verified cutover

The supported runtime, model-access and acceptance paths SHALL have no k3d or Compose-to-cluster bridge dependency. Existing experimental gateway/cluster resources SHALL remain preserved until replacement and recovery are verified. Retirement SHALL apply only to explicitly selected owned resources and MUST NOT remove unrelated Compose services, credentials or retained backups.

#### Scenario: The replacement is verified with k3d absent

- **WHEN** the supported local workflow and model-access probes run without a k3d executable, old cluster, static bridge subnet or external gateway
- **THEN** direct API access and configured in-cluster subscription access remain usable through the AX-managed installation

#### Scenario: Cutover verification fails

- **WHEN** the replacement cannot establish required access or recovery behavior
- **THEN** the prior gateway volumes and owned cluster remain available for explicit recovery without automatic deletion or unsafe reactivation of a stale token writer

### Requirement: Reconcile native maintenance with qualification

Native start/reconciliation SHALL remain the platform maintenance route. Abra SHALL observe the actual relied-upon image, profile, Gateway, principal, access and trust inputs after maintenance. Operational status changes alone MUST NOT invalidate qualification; changed or unavailable relied-upon definitions MUST block new admission until applicable qualification succeeds.

#### Scenario: A healthy installation is started again

- **WHEN** native start preserves relied-upon inputs while pods restart or readiness changes
- **THEN** Abra reuses their captured identities, reports actual readiness and does not require republication merely because operational status changed

#### Scenario: Unhealthy-cluster reconciliation reapplies defaults

- **WHEN** native recovery changes a declaration required by Abra's access or Workspace configuration
- **THEN** Abra preserves original Task/actor/Workspace custody, reports the changed input and explicit reenrollment/requalification step, and withholds readiness without silently reinstalling a platform, widening access or treating old qualification as current

### Requirement: Preserve memory continuity through native lifecycle operations

Supported workers SHALL use a qualified memory profile that preserves an admitted tool invocation across AX Task suspend/resume and quiesced local cluster stop/start. The operating procedure SHALL checkpoint active Tasks before stopping the cluster. A stock filesystem-only profile or cluster-stop success MUST NOT be treated as proof of running-process continuity.

#### Scenario: A running tool crosses cluster stop and restart

- **WHEN** the operator suspends its Task, stops and starts the cluster with native AX commands, then explicitly resumes the same Task
- **THEN** the original invocation completes once with the same Task/actor custody, source and prompt identity and no recovery prompt is submitted

#### Scenario: The cluster disappears during running work

- **WHEN** a cluster stop, crash or transport timeout leaves execution outcome unknown
- **THEN** Abra preserves ownership, pending approvals and admission identities and observes recovery without declaring completion, replaying uncertain effects or promising uncheckpointed continuity

### Requirement: Coordinate destructive native administrator maintenance

The supported procedure SHALL quiesce Abra lifecycle mutations before administrator Task replacement, metadata restore or installation deletion. It SHALL state that native name-only RPCs lack atomic expected-UID checks. Recovery SHALL compare retained identities before resuming managed mutations; simultaneous destructive administrator changes SHALL remain outside this supported coordination boundary.

#### Scenario: An administrator replaces a Task or installation

- **WHEN** planned destructive maintenance is performed through native AX or Studio
- **THEN** Abra mutations are quiesced first, and recovery observes the resulting identities before any subsequent managed mutation without claiming atomic protection against concurrent replacement

### Requirement: Observe administrator Task actions without fabricating workflow authority

Abra SHALL reconcile native or Studio Task state under captured installation, Task and actor identities. External suspension MUST NOT trigger automatic resume or a new worker prompt. Deletion or replacement MUST NOT authorize successor adoption, deliverable preservation or successful issue completion. Unrelated Tasks MUST remain outside Abra's assignment and retirement custody.

#### Scenario: Studio suspends a managed Task

- **WHEN** an administrator suspends the original Task outside Abra
- **THEN** Abra reports the suspension, prevents new worker input and preview access while stopped, and requires explicit eligible resume before further managed execution

#### Scenario: An administrator resumes the original Task

- **WHEN** native AX resumes the same captured Task and actor
- **THEN** observation reuses existing execution and prompt evidence without granting approvals or independently admitting a duplicate worker turn

#### Scenario: A Task is deleted or replaced under its name

- **WHEN** the original Task is absent or another Task/actor incarnation occupies its name
- **THEN** Abra preserves retained evidence and reports missing or conflicting custody without acting on the successor, blindly provisioning a replacement or marking the issue successfully complete

#### Scenario: Studio creates an unrelated Task

- **WHEN** a Task has no retained Abra assignment
- **THEN** its presence does not authorize Abra to prompt, adopt or retire it

### Requirement: Provide stock Studio as a separate optional administrator console

The supported setup SHALL allow unmodified Studio to inspect the same local installation's Tasks, Workspaces, Gateways and logs on its own loopback or SSH-forwarded URL. Its native administrator controls SHALL remain available. Abra's normal work MUST NOT depend on Studio being installed or running, and Studio actions MUST NOT substitute for Abra approvals or delivery receipts.

#### Scenario: An operator opens Studio

- **WHEN** compatible Studio runs against the enrolled default local AX installation
- **THEN** it shows actual managed Tasks/resources/logs on a separate URL without an embedded view, custom UI or read-only proxy

#### Scenario: Studio is closed

- **WHEN** the administrator stops the Studio process
- **THEN** AX and Abra-managed execution continue independently and retained issue/approval state is unchanged

### Requirement: Diagnose local readiness without starting the platform

Doctor SHALL distinguish missing or stopped cluster, denied access, unavailable transport, changed identities, incompatible release and missing qualification using bounded observations. It MUST NOT start or repair the cluster, resume a Task, read model secrets, publish definitions or admit a model prompt. Native inventory SHALL observe the actual upstream worker-pool layout.

#### Scenario: A local cluster is stopped

- **WHEN** doctor or worker inventory observes a stopped or unreachable installation
- **THEN** it reports unavailable capacity/readiness and the appropriate explicit native operation without treating missing observations as idle workers or starting infrastructure

#### Scenario: A cluster is recreated under the same name

- **WHEN** the observed installation identity differs from retained enrollment
- **THEN** diagnosis reports identity drift and blocks resource operations without silently rebinding existing work

### Requirement: Verify the shipped local stack with isolated native evidence

Qualification SHALL exercise the actual bundled platform, memory Workspace and access boundary before authorizing workloads. It SHALL retain sanitized evidence and clean only owned probes. Disposable acceptance SHALL use native local lifecycle operations, private state and temporary repositories without pushing to user remotes. Historical evidence MUST NOT authorize another installation.

#### Scenario: The local combination is qualified

- **WHEN** its continuity, shared preparation, credential isolation, native/preview access, exact-source checks/Review and custody probes pass
- **THEN** a machine-produced receipt authorizes only the tested inputs and workloads, with release provenance and accepted platform limitations retained

#### Scenario: A probe fails or cleanup is interrupted

- **WHEN** qualification cannot establish a required guarantee
- **THEN** it grants no new qualification, reports owned remaining resources and preserves unrelated sentinel Tasks, credentials, clusters and contexts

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
