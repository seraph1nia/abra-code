# Spec Delta

## ADDED Requirements

### Requirement: An execution identifies its workspace and each authorized assignment

Abra SHALL durably identify the issue base and writer actor independently of the active role. Before a remote operation with a potentially lost reply, Abra SHALL persist enough intent to recover its identity, including the generation, intended actor, session and prompt where applicable. The browser SHALL access assignments only through the authorized controller. Actor routing credentials and GitHub publishing credentials SHALL stay out of browser responses and worker prompts.

#### Scenario: Apply follows Explore and recovers a lost submission reply

- **WHEN** Explore hands off to Apply and Abra restarts after the Apply prompt was accepted but before Abra received the reply
- **THEN** Apply uses a distinct session on the same actor and checkout, with the installed dependencies still present
- **AND** Abra reconnects to the recorded Apply session, reconciles the recorded prompt and observes one execution of it.

#### Scenario: A stale actor name or generation is reused

- **WHEN** a role changes or Substrate replaces an actor under a previously assigned name, including between route lookup and request delivery
- **THEN** the stale route or credential cannot authorize a native write on the replacement, including initial session creation, and stale prompt contents cannot be read by the replacement
- **AND** Abra blocks writes when it cannot enforce the intended actor identity, reports how to recover, and discards delayed reads or reports from the previous assignment.

#### Scenario: Review requests repair

- **WHEN** independent checks and read-only Review examine a submission and repair is subsequently authorized
- **THEN** each examined the exact retained SHA on its own fresh actor using the pinned image and declared setup
- **AND** repair gets a new session on the original writer actor, and publication requires checks and Review for the candidate actually delivered.

### Requirement: Active observation recovers from missing notifications

Abra SHALL use notifications from an authenticated active assignment to refresh authoritative session state or durable worker reports. It SHALL reconcile on connection and reconnection, and recover missed notifications within its configured reconciliation interval even on a silent, still-connected stream. A replayed notification or report SHALL have at most one controller-visible effect.

#### Scenario: A question survives a lost notification and acknowledgement

- **WHEN** a worker records a scope question, its notification is dropped, and Abra restarts before the acknowledgement reaches the worker
- **THEN** the same question appears once and its receipt is recoverable without resubmitting the prompt.

#### Scenario: Suspension races with an open observer

- **WHEN** a pause overlaps an in-flight observation, queued refresh or reconnect
- **THEN** Abra finishes the pause and releases its observer, and observation issues no requests that can wake the suspended actor
- **AND** other active issues continue to make progress.

### Requirement: Abra's worker protocol validates both sides of an assignment

Abra SHALL define the accepted request and result of each Abra-specific worker operation. Each side SHALL verify the payload and the applicable assignment before performing its side effects or accepting evidence. Errors SHALL identify the failed operation to the controller.

#### Scenario: A candidate handoff is malformed or belongs to another assignment

- **WHEN** the actor receives an invalid handoff request or Abra receives an invalid candidate result, wrong base or stale generation
- **THEN** the receiving side rejects it and the issue's candidate ref, check receipts, approvals and delivery state are unchanged.
