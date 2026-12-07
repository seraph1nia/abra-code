# Spec Delta

## ADDED Requirements

### Requirement: Attribute native worker observations to their proven identity

A controller using native session observations SHALL distinguish a queued, consumed, cancelled or uncertain prompt by its bound identity and payload. Completion of a worker assignment requires evidence attributable to that input. Missing or ambiguous evidence SHALL retain uncertainty.

#### Scenario: One turn contains two inputs

- **WHEN** the session reports success after processing an assignment and a follow-up
- **THEN** the controller advances the assignment only if the evidence covers it and required role evidence is present.

#### Scenario: Observation loses its position

- **WHEN** a log cursor is unavailable, the returned window has a gap or the actor cannot be reached
- **THEN** the observer uses bounded supported evidence or reports unknown. It never interprets the missing window as absence or resubmits a new prompt.

#### Scenario: An ID is rebound

- **WHEN** an observed input shares a request ID but disagrees on text, attachments or session
- **THEN** the observation cannot establish admission of the requested payload.

#### Scenario: A research child returns findings

- **WHEN** a qualification run returns findings from a child to its parent
- **THEN** those findings alone cannot approve work, satisfy independent Review, close an issue or replace the managed parent’s accepted research report.
