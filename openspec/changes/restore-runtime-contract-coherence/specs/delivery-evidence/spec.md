## MODIFIED Requirements

### Requirement: Readiness is exact and explains blockers

Delivery readiness SHALL be bound to the recorded repository, PR identity, target and reviewed head. It SHALL distinguish required checks, advisory checks, review requirements, draft status, mergeability and transport uncertainty. Missing or unreadable required-check policy MUST NOT imply success. Existing projects SHALL retain their conservative all-reported-check policy until explicitly configured otherwise; no-check merging SHALL require an explicit project policy. Authoritative protection observations SHALL request and validate every consumed policy field, including legacy linear-history and approving-review requirements. A valid protected-branch response MUST NOT fail solely because the controller omitted a field it requires.

#### Scenario: Advisory check fails under an explicit required-only policy

- **WHEN** all verifiably required checks pass but an advisory check fails
- **THEN** readiness reports the advisory failure separately without treating it as a required-check failure

#### Scenario: Required context has not reported

- **WHEN** a required check exists but no result for the delivered head is available
- **THEN** readiness remains waiting and names the missing requirement

#### Scenario: Forge cannot enumerate required policy

- **WHEN** the required-only policy is selected but authoritative requirement discovery is unavailable
- **THEN** readiness remains unconfirmed and never infers that an empty reported-check list permits merge

#### Scenario: PR head changes

- **WHEN** the current PR head differs from the verified delivered commit
- **THEN** merge is refused and fresh verification and authorization are required

#### Scenario: Protected branch responds with exactly the requested fields

- **WHEN** a supported protected branch returns exactly the fields selected by the controller's policy query
- **THEN** the complete response decodes and readiness applies its required checks, linear-history restriction and approving-review requirement to the exact delivered PR

#### Scenario: Linear history conflicts with the captured merge method

- **WHEN** legacy branch protection requires linear history and the execution's captured merge method is a merge commit
- **THEN** readiness reports the merge-method restriction without attempting a bypass or silently choosing squash or rebase

#### Scenario: Legacy protection requires an approving review

- **WHEN** legacy branch protection requires approving reviews and the delivered PR lacks the required approval
- **THEN** readiness reports a review blocker while preserving the separate human merge-authorization requirement

#### Scenario: Authoritative policy field is absent

- **WHEN** an authoritative protection response omits or corrupts a required consumed field
- **THEN** readiness remains unavailable or unconfirmed and no merge is submitted from that observation

#### Scenario: Branch has no legacy protection rule

- **WHEN** the authoritative target-branch response explicitly reports no legacy protection rule
- **THEN** readiness evaluates the remaining applicable rules and captured policy without fabricating a missing legacy requirement or bypassing existing checks
