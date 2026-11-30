# Spec Delta

## MODIFIED Requirements

### Requirement: Slow work does not monopolize shared coordination

Repository checks, network calls, provisioning, process shutdown, resource retirement and worker report compilation or publication MUST execute without retaining a global coordination lock. Each slow mutating operation SHALL retain exclusive ownership of its execution until completion or confirmed interruption. Claims and capacity reservations SHALL remain atomic across independent controller processes.

#### Scenario: Unrelated work remains controllable during a long check

- **WHEN** one execution is running a check that remains active for several minutes
- **THEN** another execution can request approval, pause or retry without waiting for that check to finish

#### Scenario: Duplicate advancement is attempted

- **WHEN** two controller calls try to advance the same execution concurrently
- **THEN** at most one owns its external operation and the other observes the existing operation or a bounded busy result

#### Scenario: Worker report waits on slow evidence or compilation

- **WHEN** a worker report is stalled on actor evidence, Git observation, diagram compilation or artifact publication
- **THEN** an unrelated execution can commit an authorized control action before that stalled work completes

#### Scenario: Research submission contends through different entry routes

- **WHEN** eligible native-tool and actor-mailbox requests concurrently submit the same research report while publication is delayed
- **THEN** submission retains its original report identity and returns the matching result or a bounded retry outcome without circular lock waiting or duplicate publication

#### Scenario: Pause is requested during a stalled report

- **WHEN** a worker report is stalled on external work and the user pauses its execution
- **THEN** the controller can retain the stop request without waiting for that report, and subsequent report results cannot bypass the pause or replace the original paused native prompt

## ADDED Requirements

### Requirement: Worker report replay preserves committed effects

Worker report retries SHALL preserve their original request identity and committed effects across concurrency, lost acknowledgements and restart. Stateful report effects and their replay evidence MUST agree at commit. Changed input under the same identity MUST be refused. Replayed progress MUST retain its original observation time; keyed questions SHALL expose their current retained decision without creating another obligation.

#### Scenario: Concurrent delivery of one progress report

- **WHEN** two deliveries of the same eligible progress report, including deliveries through independent controller instances sharing retained state, pass initial observation before either commits
- **THEN** one progress effect and its original result are retained, including one observation time and any evidence identity, and the other delivery reuses that result

#### Scenario: Acknowledgement is lost after commit

- **WHEN** a progress report commits but its acknowledgement is lost and the eligible worker retries after controller restart
- **THEN** the original result is returned without advancing progress time, duplicating retained evidence or applying the mutation again

#### Scenario: Question is answered before report replay

- **WHEN** a previously committed keyed worker question has since been answered and its eligible report is retried
- **THEN** the response identifies the same current decision with its retained answer and no second question is opened

#### Scenario: Report identity is rebound

- **WHEN** a report reuses an existing tool-call identity with different input or assignment evidence
- **THEN** the controller refuses the conflicting request and preserves the original effect and replay evidence

### Requirement: Report results require current assignment authority

A worker report SHALL validate its execution, actor, session, role, prompt provenance and generation before using its request and again before committing asynchronous results or releasing an answer. Superseded results MUST NOT create valid receipts, change progress or authorize workflow advancement. Failure and recoverable rejection responses SHALL retain their existing wire meaning.

#### Scenario: Assignment changes while a report reads evidence

- **WHEN** a report starts an actor or Git read and its assignment authority is revoked before the result commits
- **THEN** the result cannot update the new assignment or receive an accepted answer under the old assignment

#### Scenario: Foreign tool provenance is supplied

- **WHEN** a report names a tool call whose native origin does not match the captured worker prompt and exact input
- **THEN** the request is refused without changing controller evidence or disclosing a successful report result

#### Scenario: Report is rejected with a recoverable domain result

- **WHEN** an eligible report receives an existing recoverable rejection such as incomplete Review coverage
- **THEN** the worker receives the same classified rejection form and can correct the request without acquiring approval, publication or lifecycle authority
