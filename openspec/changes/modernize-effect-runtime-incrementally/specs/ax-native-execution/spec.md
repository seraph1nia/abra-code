# Spec Delta

## ADDED Requirements

### Requirement: Bound an AX operation across acquisition and observation

An AX operation SHALL have one elapsed-time budget covering client acquisition, RPC attempts, retry waits, readiness polling and pagination. Wall-clock adjustments MUST NOT extend that budget. Exhaustion SHALL stop further owned attempts and report the original resource and applicable uncertainty without allocating a replacement.

#### Scenario: Client acquisition stalls

- **WHEN** readiness or client acquisition consumes the operation's remaining budget
- **THEN** the caller receives the bounded failure and no later RPC is dispatched by that attempt

#### Scenario: Wall time changes during resume

- **WHEN** the wall clock changes while resume waits for the captured Task's readiness
- **THEN** the elapsed budget remains bounded and the retained Task and assignment stay unchanged

#### Scenario: Inventory requires multiple pages

- **WHEN** a later inventory page would exceed the shared observation budget
- **THEN** the operation reports incomplete observation without restarting the budget or changing custody

#### Scenario: Lifecycle reconciliation uses several nested calls

- **WHEN** provision, suspend or retire performs acquisition, custody reads, mutation and subsequent postcondition reads
- **THEN** those calls consume one top-level budget, no further call is dispatched after exhaustion and any already dispatched mutation retains its applicable uncertainty

### Requirement: Propagate AX cancellation without replay authority

Canceling an AX call SHALL cancel its owned cancellable acquisition, request and retry waits and prevent further dispatch. Cancellation after mutating dispatch MUST preserve the original operation's possible effect until reconciled. Automatic transport retry SHALL remain limited to eligible read-only operations within the original budget.

#### Scenario: Read RPC is canceled in flight

- **WHEN** a caller cancels an active read RPC
- **THEN** its transport receives cancellation, its owned waits end and the attempt schedules no further RPC

#### Scenario: Caller cancels during retry delay

- **WHEN** cancellation occurs between eligible read attempts
- **THEN** the delay ends and no next attempt is sent

#### Scenario: Mutating RPC loses its acknowledgment

- **WHEN** cancellation or timeout follows create, resume, suspend or delete dispatch without a confirmed result
- **THEN** recovery observes the same captured resource and no generic retry reissues the mutation or releases unconfirmed custody

### Requirement: Resource release preserves preview revocation ordering

Closing or invalidating an assignment connection SHALL end its owned listeners and requests without authorizing resource deletion. Pause, handoff and retirement SHALL continue revoking and draining HTTP and upgraded preview connections before the AX lifecycle transition, including when a browser or transport disconnects mid-transition.

#### Scenario: Preview and worker listener are active during pause

- **WHEN** pause begins for the captured assignment
- **THEN** preview traffic and its upgraded sockets are revoked and drained before suspension, and released connection state cannot reconnect implicitly

#### Scenario: A successor reuses a resource name

- **WHEN** a cached connection remains after the captured Task or actor identity changes
- **THEN** it cannot deliver worker input or preview traffic to the successor
