# AX coding execution

## Purpose

Let Abra operators run coding workloads on Google AX while preserving issue ownership, recoverable OpenCode turns and exact-revision delivery evidence.

## ADDED Requirements

### Requirement: Qualify the workload on a pinned installation

Supported AX workloads SHALL identify the tested AX, Substrate and worker revisions, snapshot profile and access boundary. Support for writers SHALL require observed continuation of an already admitted turn across pause, controller restart and resume. Command-only qualification SHALL cover independent custody and recovery on the pinned installation.

#### Scenario: Files survive but the turn does not

- **WHEN** a profile restores the checkout and transcript but loses the running turn or repeats its input
- **THEN** it remains ineligible for writers and its command-only qualification is reported separately

### Requirement: Establish and reconcile exact Task custody

Abra SHALL retain the intended operation, execution generation, installation, atespace and immutable resource inputs before external creation. After creation it SHALL bind the AX Task UID and underlying actor UID. An ambiguous create, lifecycle operation or command SHALL be reconciled against the original ownership and observable postcondition before any retry.

#### Scenario: A Task was created before the controller received its reply

- **WHEN** creation times out and restart finds a resource matching the original unique operation and immutable inputs in the intended installation
- **THEN** Abra recovers the single owned resource, verifies both UIDs and continues the original operation once

#### Scenario: Custody cannot be established

- **WHEN** lookup returns a conflicting, replaced, partially created or unreadable resource whose original ownership cannot be proven
- **THEN** Abra preserves the resource, blocks attachment and mutation, and reports the operation and next safe inspection without allocating a replacement

### Requirement: Preserve exact native prompt admission and pause

AX readiness SHALL establish sandbox readiness only. Abra SHALL complete source, role, mailbox, and inventory checks before native admission. After an ambiguous submission, Abra SHALL observe the original session and prompt. Pause SHALL revoke new access and drain outstanding requests before confirming suspension. Resume SHALL validate the same resource and native assignment before restoring access.

#### Scenario: The admission reply is lost during a writer turn

- **WHEN** OpenCode accepted a prompt, the response is lost, the issue is paused mid-turn, and the controller restarts before explicit resume
- **THEN** the original in-flight tool invocation continues from its prior progress with no second dispatch, a single candidate is submitted and the same session and prompt IDs account for its work

#### Scenario: An observer reconnects after pause

- **WHEN** an observer, pending report notification or old preview connection reconnects after pause
- **THEN** the Task stays suspended and the issue retains its reservation disposition until an authorized lifecycle action

### Requirement: Preserve role custody and exact source across Tasks

The writer SHALL receive the controller-selected Git revision and retain its checkout across authorized role transfers. Project initialization and verification SHALL use their command-only workflows. Independent verification and Review SHALL each receive a fresh, distinct sandbox initialized from the adopted candidate. Delivery SHALL require the current controller-approved revision and evidence.

#### Scenario: A local-only candidate goes through the full workflow

- **WHEN** Explore hands off to Apply and Apply submits a commit available only in the controller's object repository
- **THEN** the native sessions differ on one writer, the approved planning delta survives handoff, and the verifier and Review inspect the identical submitted head on separate Tasks

#### Scenario: Repair changes the candidate after Review

- **WHEN** the controller authorizes a repair and receives an updated candidate
- **THEN** a fresh assignment uses the retained writer, the prior head's receipts cannot authorize delivery, and the replacement head requires its own checks and Review

#### Scenario: Verification stops after command execution

- **WHEN** a verifier command may have completed before its reply was received
- **THEN** Abra reconciles the command receipt against its operation, generation, actor and head, preserves uncertainty when necessary and admits no native model turn

### Requirement: Enforce role-specific egress and protect credentials

Each workload SHALL receive its authorized outbound destinations and provider access. Worker, preview and browser access SHALL exclude installation and publishing credentials. Routine operation SHALL use a scoped identity independent of installation privileges. Operators SHALL be able to determine and withdraw effective access for existing Tasks.

#### Scenario: A credential rotates or an active grant is withdrawn

- **WHEN** an operator rotates the upstream credential or revokes a running Task's access
- **THEN** authorized traffic uses the rotated credential as applicable, revoked traffic is denied or the Task is isolated before revocation is reported complete, and other authorized workloads continue

#### Scenario: Verification needs no inference

- **WHEN** the command-only verifier runs checks
- **THEN** the checks can use declared verification resources while the Task has no model grant, worker prompt or publishing credential

#### Scenario: An operator inspects AX Task metadata

- **WHEN** AX returns the Task specification or runner metadata
- **THEN** native and model credentials are absent, the Task references its original private Substrate credential template, and template recovery and deletion require its captured UID and immutable inputs

### Requirement: Bind preview and debug access to their audience and lifetime

An enabled preview SHALL reach only the authorized running writer and captured app port through its isolated origin. Debug attachment SHALL require operator authorization and explicit enablement. Stop, handoff and replacement SHALL revoke admission and drain active access. A deployment SHALL block an operation where it cannot enforce the resource identity promised within its supported trust boundary.

#### Scenario: Preview races writer handoff

- **WHEN** HTTP requests and WebSockets overlap a handoff, pause or retirement
- **THEN** old connections close and stale requests cannot wake the stopped Task or reach its successor, while another issue's preview remains usable

#### Scenario: An independent principal can replace a same-name resource

- **WHEN** another principal could replace the addressed resource between ownership validation and attachment or mutation
- **THEN** the operation requires an enforceable incarnation binding or is refused before disclosing inputs, waking, mutating or deleting a replacement

#### Scenario: An operator debug attachment is requested

- **WHEN** the deployment cannot authenticate the operator, bind the Task and revoke an existing debug attachment at handoff
- **THEN** debug access remains disabled and ordinary worker and preview access keep their own authorization boundaries

### Requirement: Preserve evidence before retirement

Abra SHALL require confirmed stop and validated, complete history for every admitted session sharing a writer or Review Task before deleting it. Retirement SHALL apply only to the owned Task and preserve shared workspace definitions. Inspection after retirement SHALL use retained evidence and expose actionable degradation when custody, transport or capture is uncertain.

#### Scenario: Earlier Explore history is incomplete

- **WHEN** Apply history is sealed but an earlier Explore session on that writer is missing a page
- **THEN** retirement preserves the Task until the missing capture is repaired and verified, including after a controller restart

#### Scenario: Cleanup or history inspection is retried

- **WHEN** a delete reply is lost or a user later opens the issue's history, diff or receipts
- **THEN** cleanup reconciles the original resource and the issue serves preserved evidence without creating, resuming or deleting another Task
