# Work policies delta

## MODIFIED Requirements

### Requirement: Research produces an independently retained report

Research-only SHALL run an assigned worker in a native worktree at a retained base with read-only native repository editing permissions and an unchanged-source report boundary. Its question, scope, acceptance criteria and configured approval policy SHALL be recorded before launch. The worker SHALL be permitted to use general native shell commands, including agent-browser, for in-scope investigation, documented local dependencies and temporary experiments inside its sandbox, subject to explicit authored denials. Source-changing experiments SHALL use separate scratch copies and screenshots SHALL use assigned scratch evidence. Completion SHALL require a validated report bound to the issue, base and worker, with findings, evidence references and limitations. Before accepting a new report the controller SHALL confirm the actual actor HEAD and Git source tree still match the retained base, refusing tracked, staged and unignored changes or unavailable validation. Ignored dependency caches SHALL be permitted. The report MUST remain accessible after native worktree retirement; research MUST NOT create a code-delivery PR or require OpenSpec implementation tasks. Scratch browser files MUST NOT be presented as durable report attachments unless separately preserved. General shell access MUST NOT authorize external writes, host provisioning or controller management.

#### Scenario: Report remains after cleanup and restart

- **WHEN** research completes, its worktree retires and the service restarts
- **THEN** the ticket still exposes the retained report and its base/evidence identity

#### Scenario: Research repository lacks OpenSpec

- **WHEN** an explicitly selected research task targets a registered repository without OpenSpec setup
- **THEN** it can run without initializing OpenSpec or requiring code-verification commands

#### Scenario: Worker attempts source mutation

- **WHEN** a research worker attempts a native repository write or a management operation
- **THEN** native tool policy rejects it and the controller does not treat the attempt as report preservation

#### Scenario: Research uses browser evidence

- **WHEN** a research worker uses agent-browser to inspect an in-scope website and capture a screenshot
- **THEN** it can use the native shell tool and assigned screenshot directory
- **AND** its retained report describes the observed evidence and any scratch-file availability limits without modifying repository source

#### Scenario: Native research outcome succeeds without a report

- **WHEN** a research worker becomes successful or idle without a retained valid report
- **THEN** the issue does not close and its resources remain available for inspection

#### Scenario: Research runs ordinary investigation commands

- **WHEN** Research uses Git history, a diagnostic script or a temporary experiment in a separate scratch copy for its accepted question
- **THEN** native shell command policy permits the investigation without a browser-only exception
- **AND** the report remains an independently retained research outcome without new implementation or repository-check prerequisites

#### Scenario: Shell experiment contaminates assigned source

- **WHEN** Research changes actor HEAD, a tracked file, staged content or an unignored file in its assigned checkout before submitting a new report
- **THEN** report acceptance is refused and the modified files remain available for deliberate repair
- **AND** restoring the assigned source and submitting a new report call under current authority can satisfy the original contract without creating implementation work

#### Scenario: Report retry follows a lost accepted acknowledgement

- **WHEN** a previously accepted report is retried with its original identity after acknowledgement loss or actor retirement
- **THEN** its retained result is returned through the existing identity rules without requiring a new actor observation or republishing the report

#### Scenario: Research index differs while working bytes match the base

- **WHEN** Research modifies a tracked file, stages the change, then restores only its working bytes to the retained base without updating the index
- **THEN** a new report is refused even though HEAD and the working-file tree match the retained base
