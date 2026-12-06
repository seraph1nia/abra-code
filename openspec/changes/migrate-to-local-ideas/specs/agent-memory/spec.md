# Spec Delta

## MODIFIED Requirements

### Requirement: Promote only selected wording from a private thought

Ideas and an explicit request to Abra SHALL support remembering a selected contiguous excerpt for a chosen registered repository or for all projects. A first publication SHALL verify the owning workspace, access to the local idea, selected wording version and exact excerpt. The full source reference SHALL stay operator-private. Reading, discussing or accepting an idea for an issue SHALL confer no memory-publication authority.

#### Scenario: Share one sentence from a phone

- **WHEN** an operator selects one sentence from a two-sentence private idea and chooses a repository as the memory destination
- **THEN** the operator sees the exact excerpt and destination, the action can finish without a model turn or issue, and a fresh authorized worker finds only the selected sentence
- **AND** an ordinary save or work-intake action leaves the memory collection untouched

#### Scenario: Selection is stale

- **WHEN** the local idea is unavailable, belongs to another workspace, or its wording differs from the selection before first publication
- **THEN** Abra requests a fresh selection or reports unavailability and publishes nothing
- **AND** later source changes do not alter a previously published excerpt

#### Scenario: Retry an accepted publication

- **WHEN** the operator retries an accepted local publication with its original request identity and payload
- **THEN** its receipt identifies the original publication and the chosen sentence is published once
