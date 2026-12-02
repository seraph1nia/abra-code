# Generated AX contracts and clean cutover

## ADDED Requirements

### Requirement: Generate AX protocol contracts from pinned upstream definitions

AX wire request, response and service contracts SHALL derive from the qualified upstream protocol and its pinned dependencies. Application callers SHALL receive compile-time checking of supported method names, request fields and response types. Generated wire types MUST NOT substitute for validation of application custody, workload or retained authority.

#### Scenario: A caller uses an unsupported method or request

- **WHEN** application code calls an AX operation with an unsupported method, misspelled field or incompatible field type
- **THEN** the required type check rejects the caller before it can ship as a runtime-only protocol failure

#### Scenario: The wire response is structurally valid but belongs to another resource

- **WHEN** AX returns a decodable Task with another Task UID, actor UID or installation binding
- **THEN** application validation refuses its use without treating successful protocol decoding as custody proof

### Requirement: Preserve canonical AX value meaning across generated decoding

The AX adapter SHALL preserve the intended meaning of enums, optional and default-valued fields when projecting generated messages into application evidence. Equivalent launch and shared-resource inputs SHALL have stable canonical identities across request construction and observed responses. Server-assigned session IDs MUST NOT change immutable launch identity.

#### Scenario: A response omits default-valued fields

- **WHEN** an equivalent AX response omits or materializes protocol defaults, optional containers or enum representations
- **THEN** the application projection retains the same documented meaning and equivalent launch and resource content produce the same canonical identity

#### Scenario: AX assigns a Task session ID

- **WHEN** a newly observed Task includes the server-assigned session ID absent from its original launch request
- **THEN** the original launch identity remains valid while changes to relied-upon commands, environment, workload or resource bindings are still detected

## MODIFIED Requirements

### Requirement: Support only current AX execution formats

Direct Substrate, private-template AX adapter, AX launch intent v2, qualification v3 and application enrollment v1 formats SHALL be unsupported for active execution. Ordinary reads SHALL preserve unsupported bytes without migration or fabricated custody. Unsupported history need not be decoded or projected. Transition SHALL use explicit owned-resource cleanup and fresh state, not a drain handler. Compatibility for unrelated supported product records SHALL remain unchanged.

#### Scenario: Experimental execution state is loaded

- **WHEN** a project, execution, setup or retained worker resource uses the removed direct or private-template execution format
- **THEN** ordinary record diagnostics identify unsupported data without migrating it, reading its legacy execution history, contacting its resources or creating AX custody; the supported transition is fresh state, and any retirement of unsupported external resources remains an explicit administrator operation

#### Scenario: Previous AX tooling state is encountered

- **WHEN** startup, diagnosis or bounded Task observation encounters launch intent v2, qualification v3 or application enrollment v1 instead of the new supported v3, v4 and v2 respectively
- **THEN** it preserves the prior bytes, reports the unsupported format and explicit cleanup/fresh-enrollment action, and refuses active continuation, new admission or automatic rebinding

#### Scenario: An operator performs the clean cutover

- **WHEN** the operator explicitly cleans selected owned work and prepares fresh controller state and qualification
- **THEN** new work uses the new workload-bound contract while current model credentials, latest gateway login/key state, private backups and unrelated resources remain preserved

#### Scenario: Startup encounters incompatible state

- **WHEN** the application starts with incompatible AX tooling state
- **THEN** the incompatibility does not authorize implicit reset, resource deletion, key rotation or acquisition of authority from today's configuration
