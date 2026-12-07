# Spec Delta

## MODIFIED Requirements

### Requirement: Validate explicit worker acknowledgements and replies

An assigned worker SHALL be able to acknowledge or answer a retained request with its correlation identity, execution generation, bounded body and optional structured evidence. The expected native sender, current assignment and request eligibility SHALL be validated. An identical duplicate reply SHALL return the existing result; a conflicting duplicate or stale/wrong-sender reply SHALL be refused. Required replies SHALL remain durable obligations until answered or explicitly disposed by an authorized controller action. Acceptance of a new reply SHALL require current authority; an already accepted reply and its evidence SHALL remain readable and valid as historical communication after generation or assignment changes. Escalating a missing response SHALL NOT fabricate a reply or erase the outstanding requirement.

#### Scenario: Current worker answers a request

- **WHEN** the expected assigned worker submits an answer with the retained identity and generation
- **THEN** Abra can retrieve that answer and evidence independently of later progress messages or restart

#### Scenario: Another worker attempts to answer

- **WHEN** a different session or stale generation supplies an otherwise valid correlation identity
- **THEN** the reply is refused and the obligation stays unresolved

#### Scenario: Worker retries after response loss

- **WHEN** the same valid reply is submitted twice
- **THEN** one answer and one business-level resolution are retained

#### Scenario: Accepted reply outlives its generation

- **WHEN** the worker's assignment or control generation changes after a correlated reply was committed
- **THEN** the accepted historical reply remains readable while the replacement cannot submit a new reply under the old authority

## ADDED Requirements

### Requirement: Keep resolved history out of recurring transport inspection

Ordinary reconciliation SHALL avoid native admission/history reads for durably answered requests and acknowledged acknowledgement-only requests unless an unresolved cancellation, ownership or checkpoint condition specifically requires them. Historical records SHALL remain available for paginated inspection, replay conflict checks and authorized cancellation. Native activity SHALL be observed independently; a resolved request MUST NOT establish session idleness. Work for a fixed set of active requests SHALL add no recurring native transport I/O as resolved history grows. Observation reuse SHALL be scoped to one reconciliation and MUST NOT supply stale authorization to a mutation.

#### Scenario: One active request follows substantial resolved history

- **WHEN** one unanswered request coexists with 200 resolved requests in the same assignment
- **THEN** recurring transport reads inspect the active request without rechecking every resolved historical admission

#### Scenario: Acknowledgement is not the required answer

- **WHEN** an answer-required request has only an acknowledgement
- **THEN** it remains active for response reconciliation

#### Scenario: Resolved message coexists with running work

- **WHEN** all communication is resolved but the native worker is executing
- **THEN** historical-message filtering does not release capacity or present the worker as idle
