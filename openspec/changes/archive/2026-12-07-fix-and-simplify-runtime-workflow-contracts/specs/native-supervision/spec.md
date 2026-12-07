# Spec Delta

## ADDED Requirements

### Requirement: Checkpoint targets have one canonical identity

Checkpoint form creation, observation and response validation SHALL agree on the canonical identity of the same retained target. Object property ordering MUST NOT change that identity. Existing canonical form metadata and exact authorization targets SHALL retain their meaning; an identity mismatch MUST refuse the response rather than minting a replacement target.

#### Scenario: Planning-baseline adoption is opened in the browser

- **WHEN** the controller presents an active planning-baseline adoption form for an unchanged retained target
- **THEN** browser observation matches the target identity created by the native form and permits an authorized response
- **AND** answering the form alone does not admit Apply, publication or cleanup

#### Scenario: Property order changes across serialization

- **WHEN** the same supported target is decoded with a different object property order
- **THEN** form creation, checkpoint observation and response validation retain the same target identity

#### Scenario: A target's content or generation changes

- **WHEN** a form response identifies an earlier target while the retained content, generation or source binding has changed
- **THEN** the controller rejects the stale response without authorizing the changed target or replacing the original receipt

#### Scenario: A form issued before upgrade remains pending

- **WHEN** a pending native form with canonical target metadata is rediscovered after upgrade
- **THEN** its original form ID, metadata and retained target remain usable under the same authority checks without recreating the form

### Requirement: Approval forms retain explicit issue or setup ownership

Issue and repository-setup approval forms SHALL remain observable and answerable through the central Abra session using their exact retained owner, execution, session, form and target. Observation MUST remain read-only. Setup ownership MUST NOT depend on a synthetic issue-ID prefix or require a work-graph issue, and ambiguous or superseded ownership MUST refuse mutation.

#### Scenario: Repository setup awaits merge approval

- **WHEN** an authorized repository setup has a pending native merge form for its retained delivered revision
- **THEN** the browser presents the form as active and the human can approve or reject it through the setup owner
- **AND** the receipt remains in the setup record and no work-graph issue is created

#### Scenario: A setup response acknowledgement is lost

- **WHEN** an exact setup form response was reserved or answered but its acknowledgement is lost
- **THEN** retry reconciles the same response and native form without duplicating the reservation or granting a different answer
- **AND** restart preserves the original response and target identity

#### Scenario: Setup execution is replaced before response commit

- **WHEN** a browser submits an earlier setup form after its execution, generation or delivered target has changed
- **THEN** the response is refused and cannot authorize the current setup or an issue with a similar identifier

#### Scenario: Multiple records claim a form

- **WHEN** more than one retained owner claims the same session and form identity
- **THEN** the controller reports ambiguous ownership and refuses to reserve or apply a response to either owner

#### Scenario: Existing issue approval request is retried

- **WHEN** an existing supported issue checkpoint request is retried after the setup approval repair
- **THEN** it keeps its original issue, form, fingerprint and response meaning and still enforces human authority and conflict checks

#### Scenario: Browser only reads approval state

- **WHEN** the browser lists or opens issue or setup approval forms
- **THEN** observation does not collect an answer, admit a worker, merge a PR or change lifecycle state
