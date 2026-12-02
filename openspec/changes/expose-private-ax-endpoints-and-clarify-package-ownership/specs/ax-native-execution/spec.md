# Spec Delta

## ADDED Requirements

### Requirement: Confirm suspension after temporary archive access

When retirement temporarily resumes a stopped Task to recover session archives, it SHALL retain the original installation, Task and actor identities through capture and suspension. Interruption, defect, timeout or lost mutation response MUST NOT authorize deletion or release ownership. Recovery SHALL reconcile the original Task and require confirmed suspension and complete archives for every affected session before deletion.

#### Scenario: An interrupted resume finishes remotely

- **WHEN** retirement is interrupted while resume is pending and AX subsequently reports that the original Task is running
- **THEN** cleanup or restart reconciliation confirms suspension of that Task; while confirmation is unavailable, custody is retained and deletion stays blocked
- **AND** recovery does not repeat the uncertain resume or act on a same-name replacement

#### Scenario: Capture or release fails

- **WHEN** archive capture fails or defects, or the suspension reply is lost
- **THEN** the controller retains recoverable evidence, reconciles the original Task and verifies archive completeness for all its sessions before any retirement
- **AND** an ordinary operator-requested resume continues to follow its own requested lifecycle
