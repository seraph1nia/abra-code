## MODIFIED Requirements

### Requirement: Declared waits are explicit and rechecked

The system SHALL retain the condition, owner, start time, optional bounded expiry and clearing action for a declared wait. Known approval and command waits SHALL use the same observable vocabulary. Expired or invalid waits MUST return to inspection rather than suppressing attention indefinitely. Only waits belonging to the current execution generation SHALL block current progress or request current disposition; earlier waits SHALL remain inspectable as historical evidence.

#### Scenario: Worker declares a dependency wait

- **WHEN** an assigned worker reports waiting on a named dependency with a clearing condition
- **THEN** supervision records the wait and uses its bounded recheck cadence instead of classifying silence as immediate failure

#### Scenario: Wait expires without progress

- **WHEN** the declared deadline passes and no clearing evidence exists
- **THEN** supervision surfaces a new incident with the unresolved condition and current owner

#### Scenario: Generation advances past an expired or invalid wait

- **WHEN** an authorized control action advances the execution generation while a previous-generation wait is expired or invalid
- **THEN** that historical wait neither blocks the current generation nor requires an impossible stale-generation disposition
- **AND** its original generation, condition, timing and existing disposition evidence remain inspectable after restart

#### Scenario: Current-generation unresolved wait remains active

- **WHEN** a wait in the current generation is waiting, expired or invalid without its required clearing evidence or authorized disposition
- **THEN** it retains the applicable block and actionable owner rather than being ignored to allow progress

#### Scenario: Observers and execution inspect the same waits

- **WHEN** task detail, aggregate attention and execution reconciliation observe an unchanged retained generation and wait history
- **THEN** they agree on which waits require current action while retaining access to historical waits

## ADDED Requirements

### Requirement: Worker report refusals return actionable outcomes

An authorized current worker SHALL receive a correlated recoverable refusal with a stable code and bounded explanation when its report fails semantic validation. Such refusal MUST NOT leave the call indefinitely pending, claim acceptance, or authorize replay of an uncertain mutation. Only explicitly identified safe semantic refusals SHALL receive this treatment; authorization failure, unmarked failure, transport unavailability and defects SHALL retain conservative handling.

#### Scenario: Research report names the wrong acceptance criterion

- **WHEN** a current Research worker submits otherwise valid report input whose acceptance criteria differ from its retained scope
- **THEN** the worker receives a recoverable acceptance refusal and can submit corrected input under a new tool-call identity
- **AND** no report acceptance or publication receipt is fabricated

#### Scenario: Research evidence names a different base

- **WHEN** a current Research worker supplies file evidence for a base different from its assigned research base
- **THEN** the worker receives a recoverable base-identity refusal with a bounded clearing action instead of an indefinitely pending tool call

#### Scenario: Refusal acknowledgement is lost

- **WHEN** a semantic refusal is durably answered but transport loses its acknowledgement and the same report call is observed again
- **THEN** the worker can recover that refusal under the same correlation identity without duplicating accepted effects or rebinding the original input

#### Scenario: Worker assignment changes during validation

- **WHEN** pause, replacement or a generation change invalidates the worker before a report outcome is released
- **THEN** the stale worker receives no accepted result or protected evidence from the superseding assignment
- **AND** the existing authorization refusal remains distinct from a correctable semantic-input refusal

#### Scenario: Storage or actor transport is unavailable

- **WHEN** a report outcome or its delivery cannot be confirmed because storage or actor transport is unavailable
- **THEN** the original identity and uncertainty are preserved for recovery without a fabricated semantic refusal or blind mutation replay

#### Scenario: Report implementation contains a defect

- **WHEN** an unexpected implementation defect occurs during report handling
- **THEN** it retains its defect classification and is not converted into input guidance or accepted output
