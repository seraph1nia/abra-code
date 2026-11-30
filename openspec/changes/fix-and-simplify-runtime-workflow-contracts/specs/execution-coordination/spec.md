# Spec Delta

## ADDED Requirements

### Requirement: Verifier command completion includes bounded process cleanup

A verifier command SHALL distinguish leader exit from output-pipe closure. After leader exit it SHALL stop its owned process group and drain bounded output within a finite cleanup deadline before confirming the result. Inherited pipes MUST NOT turn a timely successful leader exit into a command timeout. Genuine command deadline, overflow and content-mutation evidence MUST remain distinct.

#### Scenario: Successful leader leaves a child holding output pipes

- **WHEN** a verifier command exits successfully before its execution deadline while a child in its owned process group still holds stdout or stderr
- **THEN** the verifier stops the owned child, drains output within its cleanup deadline and confirms the successful leader exit without a false command-timeout flag
- **AND** the result is not released while owned process-group cleanup remains unconfirmed

#### Scenario: Leader exceeds the execution deadline

- **WHEN** the command leader is still running when its configured execution deadline expires
- **THEN** the verifier stops its owned process group and records a genuine command timeout after confirmed cleanup

#### Scenario: Command fails or exceeds its output budget

- **WHEN** a command exits nonzero or exceeds its configured output budget
- **THEN** the result retains that failure or overflow classification and bounded diagnostic output after process cleanup
- **AND** the existing candidate-mutation check still applies before a confirmed result is accepted

### Requirement: Unconfirmed command cleanup retains uncertainty

If verifier process cleanup or bounded pipe closure cannot be confirmed, the command SHALL remain explicitly uncertain rather than producing a completed result with invented cleanup or mutation evidence. The controller SHALL preserve verifier custody and refuse subsequent commands or a replacement verifier until the existing actor-cleanup protocol resolves that custody. Resource cleanup alone MUST NOT grant check success.

#### Scenario: Output pipes remain open after owned group termination

- **WHEN** a descendant outside the owned process group or another unresolved handle prevents output-pipe closure beyond the cleanup deadline
- **THEN** the command reports or retains explicit uncertainty and does not wait indefinitely or return a confirmed ordinary result
- **AND** the controller resolves the exact verifier actor's cleanup before allowing another command or replacement

#### Scenario: Group termination fails

- **WHEN** a process-group termination attempt fails without confirmation that the owned group is gone
- **THEN** cleanup uncertainty remains distinguishable from a completed command failure and the retained command is not automatically replayed

#### Scenario: Controller restarts after unconfirmed cleanup

- **WHEN** the controller restarts with a retained uncertain command and unresolved verifier custody
- **THEN** recovery preserves the original command and actor identities and resolves custody before replacement without accepting absent command evidence as success

#### Scenario: Worker pause is independent of verifier cleanup

- **WHEN** verifier cleanup is reconciled while the issue writer is paused
- **THEN** cleanup does not alter the writer's retained prompt, cancel its preserved continuation or implicitly resume it
