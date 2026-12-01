# Repository configuration delta

## ADDED Requirements

### Requirement: Admit managed work through one AX configuration

Repository execution declarations SHALL describe the supported AX installation, Workspace and Gateway references without direct-backend or private-template overrides. Offline validation SHALL reject unsupported declarations without accessing infrastructure. Missing configuration SHALL block managed admission with an actionable diagnostic and MUST NOT launch a host worker or implicitly install infrastructure.

#### Scenario: An old execution declaration is supplied

- **WHEN** configuration selects direct Substrate execution or supplies removed private-template or profile overrides
- **THEN** offline validation rejects it without stripping the obsolete fields, selecting a fallback or contacting infrastructure

#### Scenario: A repository lacks AX configuration

- **WHEN** managed work is started for a repository without the required AX declaration
- **THEN** admission explains the required setup before creating a worker, admitting a prompt or allocating a controller-host checkout

#### Scenario: Configuration is inspected offline

- **WHEN** an operator validates or displays a supported AX declaration while its installation is unavailable
- **THEN** static inspection reports the declaration without enrollment, qualification, Task allocation or repair and does not claim live readiness

### Requirement: Capture AX inputs for each execution

New executions SHALL retain their selected AX configuration and qualification inputs. Later repository configuration changes SHALL apply to subsequent admissions without retargeting retained Task, Workspace, Gateway or actor identities. A changed definition SHALL require applicable requalification or explicit recovery rather than adoption under old evidence.

#### Scenario: A repository selects a new Workspace or Gateway

- **WHEN** an operator applies changed AX references during active work
- **THEN** subsequent executions use the new qualified references while the active execution retains its captured resources and ownership

#### Scenario: A referenced resource changes under its name

- **WHEN** a captured shared resource is edited or recreated under the same name
- **THEN** the affected execution refuses operations requiring the original resource instead of adopting the changed resource or fabricating replacement custody
