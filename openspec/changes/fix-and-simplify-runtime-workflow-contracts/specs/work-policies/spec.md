# Spec Delta

## ADDED Requirements

### Requirement: Actor plans are validated from retained Git content

The controller SHALL validate an actor's planning delta against its retained source and submitted Git content without requiring a controller working tree. Validation MUST preserve the assigned change boundary, regular-file rules, captured schema identity and approval fingerprint. A valid plan MUST NOT fail solely because its retained repository is bare.

#### Scenario: Valid actor plan is retained in a bare repository

- **WHEN** Explore changes only permitted regular planning artifacts and their before/after trees are retained in the controller's bare repository
- **THEN** plan validation and configured approval can proceed without artifact directories on the controller filesystem
- **AND** approval still identifies the exact retained plan rather than authorizing different content

#### Scenario: Submitted tree exceeds the planning boundary

- **WHEN** an actor's planning delta changes repository source, another change, a protected control path, or a disallowed file mode
- **THEN** validation refuses that delta and preserves its source evidence without admitting Apply

#### Scenario: Retained planning content changes before approval

- **WHEN** a retained tree, ref, schema binding or approval target no longer matches the captured planning source
- **THEN** the controller reports the mismatch and refuses authorization under the earlier target

### Requirement: Planning simplification preserves historical source authority

Supported planning captures and pins SHALL retain their original identities, source distinctions, fingerprints and authorization meaning across upgrades and retries. Simplifying new captures MUST NOT rewrite earlier evidence, collapse unequal historical trees or manufacture missing pins or approvals.

#### Scenario: Historical source trees are equal

- **WHEN** a supported retained planning attempt identifies equal index and candidate trees with existing pins
- **THEN** it remains inspectable and eligible for its existing validation without changing stored identities, hashes, refs or consumed authorization

#### Scenario: Historical source trees differ

- **WHEN** a historical attempt identifies different index and candidate trees
- **THEN** the controller validates the original distinctions using a supported compatibility path or preserves the attempt with an explicit recovery refusal
- **AND** it never selects one tree as though both had originally matched

#### Scenario: Retained source cannot be reconstructed

- **WHEN** original planning objects or required pins are absent, conflicting or unsupported
- **THEN** the system preserves the attempt and requires explicit recovery without recapturing current content as historical authority

### Requirement: Completed controlled planning enables attributable editorial revision

A successful controlled Explore checkpoint SHALL retain completed planning evidence together with the transition to plan approval. Subsequent authorized editorial replanning SHALL recognize that completed attempt. Completion MUST preserve existing admission identities and history and MUST NOT waive fresh approval or implementation gates for revised content.

#### Scenario: Proposal review calls for a second editorial revision

- **WHEN** controlled Explore completes and independent proposal review requires an editorial revision before Apply
- **THEN** an authorized new replan can use the completed attempt as its attributable predecessor rather than rejecting it as unfinished planning
- **AND** the revised plan receives its own required review and exact-content approval

#### Scenario: Checkpoint persistence is interrupted

- **WHEN** persistence is interrupted while completing controlled planning and entering plan approval
- **THEN** restart observes the earlier checkpoint or the complete paired update, never plan approval with a newly stranded incomplete attempt
- **AND** retry does not duplicate the completed admission or rewrite its source history

#### Scenario: Earlier admission is uncertain or violated

- **WHEN** an attempted editorial revision follows an unresolved admission or a retained planning violation
- **THEN** the controller refuses replacement until the applicable explicit recovery requirements are met
- **AND** ordinary completion or retry does not erase that uncertainty or violation
