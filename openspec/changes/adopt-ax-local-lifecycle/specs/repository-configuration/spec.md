# Repository configuration delta

## ADDED Requirements

### Requirement: Enroll a persistent AX local installation explicitly

Explicit local enrollment SHALL produce persistent repository execution settings bound to the observed AX installation and approved Workspace/Gateway references. Restart MUST NOT depend on acceptance-fixture paths or hand-authored qualification receipts. Missing or unsupported enrollment SHALL block managed admission without a host-worker fallback, implicit platform installation or cluster start.

#### Scenario: An operator enrolls a local installation

- **WHEN** the supported local platform and required Abra resources have passed enrollment and qualification
- **THEN** its emitted configuration can admit managed work after application restart using the same installation, resources and scoped access without copying administrator or model secrets into repository settings

#### Scenario: Enrollment configuration is inspected offline

- **WHEN** static configuration validation or display runs without the local cluster
- **THEN** it validates and identifies declared references without creating state, installing tools, starting the cluster, enrolling or qualifying work, or claiming live readiness

#### Scenario: Local setup has not been completed

- **WHEN** a repository starts managed work with absent or incomplete local enrollment
- **THEN** admission explains the explicit native setup or enrollment step before allocating a Task, admitting a worker prompt or using a controller-host worker

### Requirement: Declare model access through qualified endpoint references

Model-access configuration SHALL identify the selected provider/model, endpoint and applicable enrolled Gateway for direct API access or in-cluster subscription access. API-key configurations MUST NOT require LiteLLM. Provider keys, proxy keys, master keys and OAuth state MUST NOT appear in repository settings or safe configuration output. Missing access MUST NOT silently select another route or model.

#### Scenario: An operator chooses direct provider API access

- **WHEN** a repository has a qualified HTTPS provider endpoint with native Gateway credential injection
- **THEN** its configuration remains usable with LiteLLM absent and retains the selected provider/model and secret references without embedding their values

#### Scenario: Subscription access is unavailable

- **WHEN** the configured in-cluster LiteLLM service or subscription login is unavailable
- **THEN** managed admission reports the missing route or reauthentication requirement without falling back to an old Compose gateway, direct paid API access or another model

### Requirement: Preserve installation binding across native local lifecycle changes

Repository declarations and executions SHALL distinguish stable local installation identity from its context name and operational availability. Configuration changes SHALL govern subsequent work while existing executions retain captured installation, resource, source and approval evidence. A recreated cluster or changed definition MUST NOT inherit authority from a retained name or an earlier qualification receipt.

#### Scenario: A stopped installation returns with the same identity

- **WHEN** the operator starts the original local cluster through AX and required inputs remain qualified
- **THEN** observation reuses existing enrollment and retained execution evidence without resetting state, fabricating resources or automatically resuming paused work

#### Scenario: The local cluster is deleted and recreated

- **WHEN** the same context or cluster name resolves to a new installation identity
- **THEN** old executions remain bound to their original evidence and unavailable for mutation, while explicit enrollment and qualification are required before new work uses the new installation

#### Scenario: A repository changes its Workspace or Gateway

- **WHEN** an operator applies new local execution references while work exists
- **THEN** new admissions require applicable qualification and existing work retains its original references rather than silently adopting new definitions
