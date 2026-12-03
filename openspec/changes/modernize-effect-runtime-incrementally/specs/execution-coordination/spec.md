# Spec Delta

## ADDED Requirements

### Requirement: Cancellation preserves admitted external work

Cancellation SHALL reach owned local waits, requests and processes where supported. Ending a caller's wait MUST NOT prove an admitted external mutation or verifier command stopped. Its original identity and uncertainty SHALL remain retained until authoritative completion or stop evidence permits release or retry.

#### Scenario: Caller leaves after verifier admission

- **WHEN** a caller disconnects after a verifier command's intent is retained
- **THEN** the command remains owned by its application and a later read observes that same command's running, completed or uncertain state without executing it again

#### Scenario: Shutdown cannot confirm process termination

- **WHEN** shutdown requests termination but cannot confirm the owned process group and pipes have stopped
- **THEN** the outcome remains explicitly unresolved and ownership is not reported safely released for a conflicting writer

#### Scenario: A late result belongs to an old generation

- **WHEN** canceled work finishes after its execution generation changes
- **THEN** the result cannot authorize advancement or replace the new generation's evidence

### Requirement: Worker replies remain durable across waiter lifetimes

A worker request's stored identity and reply SHALL remain authoritative independently of live notification waiters. Canceling one wait SHALL release only its local notification resources. Duplicate delivery, missed notification or restart MUST NOT lose a retained reply, execute another command or rebind the request to different content.

#### Scenario: One reply waiter is canceled

- **WHEN** two waits concern the same retained request and one is canceled
- **THEN** the remaining eligible waiter can receive its retained answer and the canceled waiter leaves no listener behind

#### Scenario: A reply notification is missed

- **WHEN** a reply is committed while its receiver is disconnected or the process restarts
- **THEN** rereading the original request retrieves the committed reply without relying on the lost notification

### Requirement: Storage adapter replacement preserves atomicity

Changing a storage adapter SHALL preserve the supported on-disk format, ownership checks, transactional source linking, committed revisions and cross-process claim exclusion. No external wait SHALL enter the synchronous atomic change. Cancellation or failure SHALL leave a fully committed result or a rollback with the original recovery identity.

#### Scenario: Source linking fails during work creation

- **WHEN** a transaction creates work but cannot retain its required source link
- **THEN** both changes roll back and same-request retry cannot produce an orphan or a second issue

#### Scenario: Independent controllers claim one issue

- **WHEN** separate processes attempt to claim the same available issue through the selected adapter
- **THEN** at most one claim succeeds and the other observes the existing ownership without overwriting it

#### Scenario: Adapter acquisition is interrupted

- **WHEN** acquisition or transaction setup is interrupted before a complete usable connection is returned
- **THEN** opened resources are released and existing database bytes and committed evidence remain readable
