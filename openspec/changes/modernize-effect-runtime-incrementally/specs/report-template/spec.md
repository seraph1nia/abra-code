# Spec Delta

## ADDED Requirements

### Requirement: Preserve bounded diagram admission and deadlines

Diagram preparation SHALL admit at most two active batches and eight queued batches, returning an immediate classified busy result on overflow. Each accepted batch SHALL share one 60-second default budget across queue and render time. Expired or canceled queued work SHALL release its waiting capacity promptly and SHALL not later start rendering.

#### Scenario: Diagram admission is full

- **WHEN** two batches are active and eight more are queued
- **THEN** another batch receives a busy result without waiting for admission or allocating another renderer

#### Scenario: Queued work expires

- **WHEN** an accepted batch consumes its deadline while waiting
- **THEN** it returns its timeout result, releases its queued capacity and cannot launch a renderer when a slot becomes available

#### Scenario: Caller is canceled before admission

- **WHEN** a caller is canceled while prerequisites are being acquired
- **THEN** its eventual acquisition result cannot admit a new batch or launch a renderer for that canceled call

### Requirement: Shared compilation survives independent waiter cancellation

Concurrent eligible requests for the same compiler and source SHALL share in-flight compilation. Canceling one waiter SHALL detach that waiter while another remains eligible. When no eligible waiter remains, owned compilation resources SHALL be released. Cache reuse SHALL preserve the existing compiler/source identity and byte and entry limits.

#### Scenario: One of two compilation waiters leaves

- **WHEN** two callers share compilation and one cancels
- **THEN** the other can receive its verified diagram and cancellation does not trigger a duplicate compilation

#### Scenario: All compilation waiters leave

- **WHEN** the final eligible waiter cancels or expires
- **THEN** abandoned work cannot publish a later success into its canceled batch and owned rendering resources are cleaned up

### Requirement: Renderer cleanup cannot leak scheduling capacity

Every accepted diagram batch SHALL release its scheduling capacity on success, failure, timeout and cancellation, including when renderer cleanup fails. Renderer initialization failures SHALL remain retryable after prerequisite repair. Portable report generation SHALL retain current resource blocking, exact data embedding and offline artifact validation.

#### Scenario: Renderer close fails

- **WHEN** a batch's renderer cleanup fails
- **THEN** later eligible batches can still use the released scheduling slot and the failure cannot be advertised as a verified diagram

#### Scenario: Repaired compiler is acquired again

- **WHEN** an initial renderer acquisition fails and its prerequisite is repaired
- **THEN** the same service instance can make a later successful acquisition without retaining the rejected attempt indefinitely

#### Scenario: Portable host uses the new scheduler

- **WHEN** a saved document is exported with the retained implementation
- **THEN** its isolated portable host enforces the same diagram bounds and renders offline without live application dependencies
