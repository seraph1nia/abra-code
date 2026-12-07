## ADDED Requirements

### Requirement: Independent full-spec Review verifies the accepted change

Independent full-spec Review SHALL assess completeness, correctness and coherence with concrete evidence, identify conflicts and explain intentionally inapplicable checks. A pass requires assessment of all applicable evidence and resolution of blocking findings and conflicts. Advisory suggestions MUST NOT expand scope. Lightweight Review SHALL verify the retained short contract.

#### Scenario: A passing report lacks verification evidence

- **WHEN** a full-spec reviewer submits a pass without the specification assessments
- **THEN** the controller rejects the report and does not archive or deliver the change

#### Scenario: A report claims success while scenario evidence is unavailable

- **WHEN** an applicable assessment is unverified or failed but the report claims success
- **THEN** the controller rejects the contradictory verdict without replacing the retained review evidence

#### Scenario: A schema intentionally omits checks

- **WHEN** the reviewer explains inapplicable schema checks and verifies all applicable checks with no blocking findings or unresolved conflicts
- **THEN** Review can pass without requiring omitted artifacts or implementing advisory suggestions

#### Scenario: A legacy pass is awaiting the Review checkpoint

- **WHEN** a retained full-spec pass has no specification verification evidence and has not advanced past the Review checkpoint
- **THEN** the controller blocks archival and explicit retry obtains fresh checks and independent Review evidence

### Requirement: Contradictory evidence does not silently redefine accepted scope

Unresolved contradictions SHALL retain their source references and conflicting expectations. Correction requires a durable scope decision even when Review labels the issue in scope. Correction within unchanged scope SHALL retain the plan and rerun checks and independent Review. Changed requirements SHALL use configured replanning approval or explicit short-contract revision. Existing archival and revision protections apply.

#### Scenario: A reviewer labels a spec and CI contradiction as in scope

- **WHEN** Review reports unresolved conflicting sources while requesting an in-scope repair
- **THEN** the controller retains uncertain scope and a durable decision, preserving the approved plan and admitting no automatic repair

#### Scenario: Obsolete expectations are confirmed

- **WHEN** a decision establishes that the approved behavior remains correct and the Supervisor explicitly retries correction of an obsolete test
- **THEN** Apply preserves the approved plan and previous checks and Review evidence are invalidated

#### Scenario: Requirements must change

- **WHEN** a decision determines the accepted behavior must change
- **THEN** full-spec work returns through replanning and configured approval of the revised plan rather than rewriting the plan during Apply or Review
