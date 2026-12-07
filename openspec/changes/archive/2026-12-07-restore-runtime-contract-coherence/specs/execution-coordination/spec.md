## ADDED Requirements

### Requirement: Verifier interruption preserves owned resource custody

The controller SHALL retain creation intent before provisioning, exact verifier identity before activation, and cleanup custody across success, failure, interruption and timeout. Cancellation SHALL establish confirmed quiescence or report unconfirmed cleanup with durable custody evidence. An interrupted or superseded result MUST NOT grant verification authority. Verifier cleanup MUST preserve the writer's separate pause and continuation semantics.

#### Scenario: Actor creation precedes a lost response or failed identity commit

- **WHEN** external verifier creation may have completed but cancellation, a lost provisioning response or failed persistence prevents retaining its exact actor identity
- **THEN** restart reconciles the original durable creation intent or reports explicit provisioning uncertainty before activating an actor or provisioning a replacement
- **AND** it neither abandons the possible resource nor deletes an actor whose identity has not been verified

#### Scenario: Pause interrupts a running verifier

- **WHEN** an authorized pause interrupts an execution while its isolated verifier is active
- **THEN** the controller attempts owned verifier cleanup and reports confirmed quiescence or actionable unconfirmed cleanup
- **AND** it does not discard the actor identity, mark unconfirmed retirement successful or accept a superseded check result

#### Scenario: Cancellation occurs after activation but before a command result

- **WHEN** cancellation arrives after the verifier resumes and before a command result is retained
- **THEN** cleanup remains owned even though ordinary result processing does not complete
- **AND** the cancelled command is not automatically resubmitted solely because its response is absent

#### Scenario: Cleanup completes after its operation is superseded

- **WHEN** owned verifier cleanup confirms quiescence or retirement after the execution generation or operation has changed
- **THEN** the controller can reconcile the exact retained resource's cleanup evidence against fresh state without granting the old operation authority to accept command results
- **AND** it preserves independently committed execution fields and refuses a cleanup update if that resource identity no longer matches

#### Scenario: Shutdown interrupts verification

- **WHEN** the controller shuts down during isolated verification
- **THEN** its cleanup obligation and exact actor identity remain recoverable after restart, including when external stop confirmation is unavailable

#### Scenario: Cleanup fails independently of a command failure

- **WHEN** a verifier command fails and stopping or retiring its actor also fails
- **THEN** retained evidence distinguishes the command failure from unresolved actor cleanup and exposes the clearing action
- **AND** neither failure erases the other's evidence or implies a successful verification receipt

#### Scenario: Writer is paused independently

- **WHEN** a writer's native session is paused while verifier resource cleanup is reconciled
- **THEN** verifier cleanup does not cancel that writer's queued input, interrupt its preserved native continuation or change its retained prompt identity

### Requirement: Verifier recovery resolves earlier custody before replacement

Before replacing retained verifier evidence, recovery SHALL inspect and resolve every earlier unresolved verifier for the execution, including one from a previous operation or control generation. Recovery MUST preserve command uncertainty and exact actor identity. Missing or conflicting external identity SHALL prevent unsafe replacement or deletion; a changed operation identity alone MUST NOT erase resource custody.

#### Scenario: New operation follows interrupted verification

- **WHEN** an execution starts an authorized new operation while its previous verifier has no confirmed cleanup
- **THEN** the earlier actor is reconciled before its evidence can be replaced by a new verifier
- **AND** an unresolved earlier actor remains visible with a bounded recovery action

#### Scenario: Retirement succeeds but its receipt is lost

- **WHEN** a verifier's owned retirement completed externally but its acknowledgement or retained receipt was lost
- **THEN** recovery reconciles the same actor identity and records only the confirmed outcome without inventing a replacement identity

#### Scenario: Actor name now denotes another actor

- **WHEN** recovery finds that the retained verifier name belongs to a different actor identity
- **THEN** it refuses to stop or delete the replacement and reports an identity conflict with the original custody evidence intact

#### Scenario: Service restarts with uncertain command admission

- **WHEN** a retained verifier command has no conclusive result after restart
- **THEN** recovery observes its existing evidence or reports unresolved execution instead of replaying the command under a fresh identity
