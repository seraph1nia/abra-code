# sandbox-history Specification

## Purpose

Preserve worker conversation evidence independently of disposable actors while keeping history reads bounded and free of native replay.

## Requirements

### Requirement: Durable resumable native history

The controller SHALL incrementally preserve complete native messages, including tool content, under exact execution, actor and session identity. Capture SHALL checkpoint page progress and recover after restart. A final completeness receipt MUST require quiescence, terminal pagination and validation of all retained pages. Absence SHALL require explicit not-found evidence and retained proof that native admission was never attempted.

#### Scenario: Capture restarts between pages

- **WHEN** capture fails after a committed page and the controller restarts
- **THEN** retry resumes committed progress and retains every native message without duplicate display entries

#### Scenario: Long conversation and tool output

- **WHEN** the conversation exceeds eight messages and visible excerpt limits
- **THEN** all native message content is preserved while chat projection still declares truncation

### Requirement: Retained reads never wake actors

Stopped and retired history SHALL read only controller evidence through owned issue/session selection and bounded, session-bound cursors. Legacy excerpts SHALL remain readable without fabricated completeness or new native access. Raw native records MUST NOT become replay prompts or a generic browser endpoint.

#### Scenario: Older history after retirement

- **WHEN** the actor is deleted and the user pages backward through its owned session
- **THEN** retained pages cover all visible messages within existing response bounds without native calls

#### Scenario: Legacy excerpt has no archive

- **WHEN** a stopped session has only a legacy excerpt
- **THEN** that excerpt remains readable but does not establish complete archival

### Requirement: Pause preserves native continuation

Pausing SHALL suspend the actor without interrupting its in-flight native execution or cancelling its inbox for archival. Pause captures SHALL remain provisional and MUST NOT authorize retirement. Resume SHALL preserve the original native prompt and invalidate prior archive authority before continuing.

#### Scenario: Pause while a native tool runs

- **WHEN** the controller pauses a worker during a native tool call
- **THEN** archival does not interrupt that call and explicit resume continues the same native prompt; a terminal stop or explicit retirement recovery must still seal history before deletion
