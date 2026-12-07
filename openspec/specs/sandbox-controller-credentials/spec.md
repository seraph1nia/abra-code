# sandbox-controller-credentials Specification

## Purpose

Bind the controller to its enrolled AX resources while renewing and retiring only its own access credentials.

## Requirements

### Requirement: Refresh existing scoped credentials on demand

Before authenticated operations, an enrolled sandbox SHALL refresh controller
Kubernetes, Substrate API and publisher tokens when needed and copy the current
native controller-pod router identity and trust. It MUST retain the enrolled
cluster, service-account UIDs, principals and audiences. Administrative credentials
MUST remain outside runtime clients. Refresh SHALL require no daemon or bootstrap
rerun after ordinary leaf expiry.

#### Scenario: Controller returns with expired local credentials

- **GIVEN** the enrolled local platform authority is available
- **WHEN** Abra opens after its local tokens and copied router certificate expire
- **THEN** the next authenticated operation obtains current scoped credentials
- **AND** cluster and principal identities remain unchanged

#### Scenario: Concurrent callers need refresh

- **WHEN** controllers sharing one state directory refresh together
- **THEN** issuance is serialized and only validated complete files are published
- **AND** metadata is committed last so interrupted publication can be retried

### Requirement: Connections read current credentials

New and reopened RPC, event, preview and Kubernetes forwarding connections SHALL
use current authentication and trust. A retained client MUST NOT capture TLS bytes
for its entire lifetime. Reconnection MUST preserve actor identity checks.

#### Scenario: A retained client reconnects after refresh

- **WHEN** current credential files replace the former files
- **THEN** the retained client's next connection loads the current material
- **AND** an owned failed port forward can reopen with current scoped credentials

### Requirement: Credential failures are bounded and safe

Refresh SHALL retain last-valid material during transient failure and persist
bounded retry deadlines. Expired credentials MUST block new authenticated
operations. Changed or revoked enrollment MUST block automatic adoption.
Health MUST exclude tokens, private keys and administrative material.

#### Scenario: Issuer outage lasts beyond local expiry

- **WHEN** renewal remains unavailable after local credentials expire
- **THEN** authenticated operations wait with a safe reason and retry deadline
- **AND** expired material is never reported as healthy

#### Scenario: Cluster or service account changes

- **WHEN** observed identity differs from the enrollment
- **THEN** refresh refuses the replacement and does not publish its credentials
