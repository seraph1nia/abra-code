# ax-native-execution Specification

## Purpose

Run Abra's managed coding work through one supported AX architecture, with qualified environments, explicit operator setup and preserved workflow and preview guarantees.

## Requirements

### Requirement: Delegate managed execution to AX

Every managed worker SHALL use an AX Task. AX SHALL own Task provisioning, lifecycle, Workspace preparation and Gateway binding. The supported deployment SHALL use an isolated installation with one trusted controller. Routine Abra operation MUST NOT manage Substrate actors, per-worker templates or egress resources directly.

#### Scenario: An operator starts managed work

- **WHEN** a configured repository admits a writer, command verifier, setup worker or independent Review
- **THEN** it uses an AX Task under the captured installation and has no selectable direct execution backend

#### Scenario: Infrastructure observation is required

- **WHEN** Abra needs native networking, worker capacity observation or physical-absence confirmation after an ambiguous AX operation
- **THEN** it uses its scoped authenticated platform access without gaining actor, template or egress mutation authority

### Requirement: Bind operations to captured resource identities

Every provisioned resource SHALL retain its AX installation, atespace, Task UID, underlying actor UID and qualified profile identity. Operations SHALL validate captured resource and launch identities before lifecycle mutation, worker input/RPC delivery or preview access. Bounded read-only validation observations SHALL remain permitted. Pending preparation SHALL differ from provisioned resources. Uncertain mutations MUST be reconciled before repetition.

#### Scenario: A Task name is reused

- **WHEN** a lifecycle, worker RPC or preview action encounters another Task or actor incarnation under the recorded name
- **THEN** it refuses access before mutation or input delivery and preserves the original ownership evidence

#### Scenario: A create or delete reply is lost

- **WHEN** Abra cannot establish whether a Task mutation completed
- **THEN** it observes the original Task and applicable physical actor postconditions before retrying or releasing custody, without allocating a replacement blindly

#### Scenario: Restore contains inconsistent identities

- **WHEN** restored AX metadata disagrees with a supported execution's captured Task or actor UID
- **THEN** recovery refuses mutation and does not adopt the restored successor

### Requirement: Share preparation while preserving exact source

Tasks SHALL inherit a qualified versioned Workspace profile with independent writable state. Reusable preparation SHALL exclude native sessions and credentials. Repository-specific setup SHALL follow import of the exact captured source, including unpublished local candidate commits. Abra MUST NOT require remote publication to prepare a verifier or Review.

#### Scenario: Two Tasks share a Workspace

- **WHEN** separate Tasks start against one prepared Workspace
- **THEN** they reuse the qualified preparation while one Task's edits and sessions cannot appear in the other

#### Scenario: A candidate exists only locally

- **WHEN** fresh command verification or independent Review receives an unpublished candidate
- **THEN** it inspects the exact captured head after the required source and setup ordering, without publishing that head first

### Requirement: Keep credentials outside managed worker state

Real model credentials SHALL remain in the standard platform credential provider and reach approved HTTPS origins through Gateway injection. Worker configuration and Task metadata SHALL contain placeholders only. Routine controller access MUST NOT read publishing or model secrets. Native control SHALL authenticate through the qualified platform route.

#### Scenario: An authorized worker calls its provider

- **WHEN** a writer calls an approved model origin
- **THEN** the platform injects the required credential without exposing its real value in the guest, Task metadata, retained logs or browser responses

#### Scenario: Another principal attempts access

- **WHEN** a neighboring worker or unauthorized caller attempts native control, direct-route bypass or disallowed model egress
- **THEN** it is denied before receiving protected data or controller authority

#### Scenario: Credential access changes

- **WHEN** an operator rotates a provider key or withdraws one captured Task's effective access
- **THEN** refresh obeys the qualified bound and withdrawal is confirmed for that Task while another authorized Task can continue; a Gateway declaration edit alone is not reported as live revocation

### Requirement: Preserve coding continuity and acceptance gates

AX execution SHALL preserve one admitted prompt across uncertain replies and controller restart, running-tool memory continuity on explicit resume, assignment and capacity ownership, independent exact-head checks and Review, and delivery approvals. Supported AX history SHALL remain available after confirmed retirement. Deletion MUST follow required evidence preservation.

#### Scenario: A reply is lost before pause and restart

- **WHEN** an admitted prompt's reply is lost and the controller restarts after pausing inside a tool
- **THEN** explicit resume continues the original tool with one admitted prompt and candidate, without a second writer or lost custody

#### Scenario: A coding workflow finishes

- **WHEN** a full-spec or lightweight execution completes its required checks, independent Review and approvals
- **THEN** delivery uses the exact verified head and retirement preserves complete retained history before releasing its resource

### Requirement: Preserve iframe previews with lifecycle revocation

Abra SHALL expose the current running writer's declared application port through its authenticated preview gateway, supporting iframe HTTP, streaming and WebSocket traffic. Preview access MUST NOT expose platform credentials or verifier ports. Abra-managed pause, role handoff and retirement SHALL revoke and drain preview traffic before their lifecycle transition.

#### Scenario: The user opens a running application's preview

- **WHEN** the current writer serves an app on its declared preview port
- **THEN** its iframe can load the app and use streaming responses and WebSockets through the authenticated tunnel

#### Scenario: Preview access survives in a browser tab

- **WHEN** Abra pauses, hands off or retires the captured writer while its preview remains open
- **THEN** old HTTP and upgraded connections lose access and cannot resume the worker or reach a successor; opening a preview for stopped work requires explicit resume

### Requirement: Provide persistent AX enrollment

Explicit Abra enrollment SHALL publish or reuse owned application definitions against the supported native AX-local installation. AX SHALL own platform installation, lifecycle and bundled versions. Enrollment SHALL emit private persistent configuration, check ownership/conflicts before writes and preserve native default credential/access grants. Startup and offline commands MUST NOT enroll or start infrastructure implicitly.

#### Scenario: An operator prepares a persistent installation

- **WHEN** the operator starts the supported stock AX-local platform and supplies the approved immutable worker image and private enrollment inputs
- **THEN** enrollment reports captured installation/shared-resource identities, scoped persistent access and configuration usable after restart, without a second platform or acceptance-fixture dependency

#### Scenario: Enrollment is repeated or conflicts

- **WHEN** enrollment encounters existing matching definitions or different resources under the intended identities
- **THEN** it respectively reuses them or reports the conflict without rotating credentials, replacing active resources or claiming success for unverified inputs

#### Scenario: Shared defaults or prerequisites differ

- **WHEN** required credential-provider policy, HTTPS trust or native access declarations are unavailable or differ from relied-upon inputs
- **THEN** enrollment or diagnosis reports the explicit required action, preserves native default grants and unrelated Studio workloads, and grants no qualification through a whole-policy replacement or implicit runtime repair

### Requirement: Issue qualification only from applicable evidence

Qualification SHALL be generated from passing probes of the actual installation, pinned version, Workspace/profile recipe and intended access boundary. It SHALL identify approved workloads and public provider configuration. Relevant input drift SHALL prevent admission until requalified. Failed or interrupted qualification MUST NOT issue authority for unproven inputs.

#### Scenario: An operator qualifies a persistent Workspace

- **WHEN** its supported continuity, shared preparation, native authentication and workload-specific credential isolation probes pass
- **THEN** the operator receives a machine-produced qualification record bound to those inputs and no hand-authored receipt is required to admit work

#### Scenario: A definition changes or a probe fails

- **WHEN** a relevant qualified definition changes, or required probes fail or are interrupted
- **THEN** admission remains blocked for unqualified inputs, an earlier receipt cannot authorize the changed configuration, and bounded failure evidence identifies the next action

#### Scenario: Qualification runs beside existing work

- **WHEN** qualification allocates temporary Tasks, test credentials or other probe resources
- **THEN** it uses dedicated owned identities, registers cleanup before allocation, retains sanitized evidence and cleans only its probes without rotating existing provider keys or disrupting existing work

### Requirement: Bind qualification to approved access declarations

Qualification SHALL bind the relied-upon Workspace/profile, Gateway identities and specifications, enrolled principal and declared access-policy identity. Admission SHALL check these bindings against its intended configuration before Task creation. Command-only qualification SHALL record its Gateway selection, including explicit absence. Secret values MUST NOT enter receipts; rotation of a value behind an unchanged approved reference SHALL remain supported.

#### Scenario: A configured Gateway differs from the qualified one

- **WHEN** a repository changes Gateway, a Gateway is recreated or edited, or enrollment or a relied-upon access-policy declaration changes
- **THEN** admission refuses the mismatched qualification before creating a Task or admitting a prompt, even if the Workspace is unchanged

#### Scenario: A secret value rotates behind its existing reference

- **WHEN** only the value of an approved provider secret changes
- **THEN** existing qualification does not require the real value or a new receipt, and refresh follows the qualified provider behavior

### Requirement: Observe explicitly qualified access policy

Qualification SHALL enumerate a finite set of relied-upon non-secret policy declarations with stable identities and content fingerprints. Enrollment SHALL grant narrow read-only observation of those declarations. Admission SHALL reject changed, replaced or unavailable policy inputs. This contract MUST NOT require computing all effective cluster authorization or reading Secret values.

#### Scenario: An installation captures its access declarations

- **WHEN** an administrator enrolls an installation for qualification
- **THEN** its declared inputs identify the controller access Roles and Bindings, AX API isolation NetworkPolicy, Substrate viewer binding, credential-provider namespace policy and applicable public HTTPS trust declarations; routine access can observe the named declarations without policy mutation authority

#### Scenario: A captured policy is changed or cannot be observed

- **WHEN** a named policy declaration has a different identity or content fingerprint, or its read fails
- **THEN** admission and doctor report the changed or unverified input and grant no new worker authority from the previous qualification

### Requirement: Diagnose AX readiness without executing work

Doctor SHALL provide bounded per-installation results for missing setup, authenticated connectivity, installation identity, declared shared resources and applicable qualification. Results SHALL distinguish observed readiness from unavailable checks and include actionable safe diagnostics. Doctor MUST NOT install, repair, resume, allocate Tasks, read model secrets or admit prompts.

#### Scenario: A configured installation is ready

- **WHEN** doctor can authenticate and validate its declared resources and qualification
- **THEN** it reports those observations separately from untested provider-request success without creating a worker

#### Scenario: One installation is unavailable

- **WHEN** configured access is missing, denied, unreachable, mismatched or unqualified
- **THEN** doctor reports the specific blocker with an unsuccessful command outcome, continues independent checks and makes no lifecycle mutation
