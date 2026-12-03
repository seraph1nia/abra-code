# Spec Delta

## ADDED Requirements

### Requirement: Nested AX work retains original operation ownership

All nested work for one AX action SHALL inherit its original elapsed deadline and cancellation. Reusing an observation or lifecycle helper MUST NOT implicitly create a new operation or extend the action's lifetime. After expiry or cancellation, late acquisition or response completion MUST NOT dispatch further AX mutations. Independent actions SHALL retain independent lifetimes.

#### Scenario: Nested lifecycle work omits deadline plumbing

- **WHEN** an AX action invokes nested custody, mutation and postcondition work without specifying a new deadline at each step
- **THEN** all steps remain bounded by the original action and cannot obtain a fresh timeout through default arguments

#### Scenario: Acquisition finishes after the action expires

- **WHEN** a stalled acquisition becomes available after its requesting action expires
- **THEN** that action reports its bounded uncertainty and dispatches no late mutation using the acquired connection

#### Scenario: An uncooperative RPC completes late

- **WHEN** an RPC ignores cancellation and completes after its action has ended
- **THEN** its completion cannot advance that action into another read, mutation or readiness attempt

#### Scenario: Readiness or pagination consumes the remaining time

- **WHEN** nested readiness polling, an eligible read retry or a later inventory page exhausts the original action's elapsed budget
- **THEN** the action stops scheduling further attempts without restarting its deadline or changing custody

#### Scenario: Mutation dispatch precedes cancellation

- **WHEN** cancellation occurs after a lifecycle mutation was dispatched but before its effect is confirmed
- **THEN** the original resource and possible effect remain subject to custody reconciliation and the mutation is not automatically replayed

#### Scenario: Another action uses shared acquisition

- **WHEN** one action ends while an independent eligible action still awaits the same shared connection acquisition
- **THEN** the independent action can continue under its own deadline while the ended action cannot dispatch further work

#### Scenario: Wall time changes during an action

- **WHEN** the wall clock changes while an AX action is awaiting acquisition or readiness
- **THEN** its remaining elapsed budget is not extended by that wall-clock change
