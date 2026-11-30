# Spec Delta

## ADDED Requirements

### Requirement: Research publication preserves immutable bytes and receipt identity

Research publication SHALL exclusively install bounded report bytes at the retained owned destination and verify their digest and size before committing its receipt. Retry or restart SHALL reconcile matching bytes under the original identity. Conflicting, escaping, oversized or non-regular files MUST be refused without replacing them or granting research acceptance. Existing scope, base, worker and generation checks SHALL remain authoritative.

#### Scenario: Publication completes before its receipt is retained

- **WHEN** retained research input identifies an already published matching Markdown file but the receipt commit was interrupted
- **THEN** recovery verifies the original bytes and destination and retains the original receipt identity without recapturing findings or replacing the file

#### Scenario: Supported retained input has no destination yet

- **WHEN** a supported retained research publication intent has valid original content, digest, size and destination and no published file
- **THEN** recovery publishes those exact bytes at that destination under the original report identity

#### Scenario: Conflicting bytes occupy the destination

- **WHEN** different bytes occupy the owned report destination before or during publication
- **THEN** publication refuses the conflict, preserves those bytes and cannot commit a receipt claiming the intended report was published

#### Scenario: Publication authority changes after bytes are installed

- **WHEN** report bytes are installed but the execution, research assignment, scope or generation no longer authorizes the receipt commit
- **THEN** the superseded attempt gains no valid acceptance receipt and retained files or staging remain preserved for guarded inspection or recovery

#### Scenario: Report input or location is unsafe

- **WHEN** retained publication identity names another destination, a path traverses a symlink, the destination is not a regular file, or Markdown exceeds the existing 64 KiB bound
- **THEN** publication or reading fails with its classified bounded diagnostic and preserves unrelated files and prior valid receipts

#### Scenario: Existing research report is reopened after upgrade

- **WHEN** a supported pre-change research receipt is read after the implementation is updated
- **THEN** its original path, content digest, byte count and research bindings retain their meaning without rewriting the report or requiring a new publication identity

### Requirement: Apply preparation is consistent across entry and recovery

Initial Apply entry, restart recovery of an authorized Apply phase and retry after capacity waiting SHALL enforce the same applicable schema, planning readiness, approved-content and configured approval checks before a fresh worker turn. Full-spec and lightweight policies SHALL retain their different prerequisites. Preparation MUST NOT itself grant phase, scope or correction authority.

#### Scenario: Approved content changes before an Apply entry path

- **WHEN** planning content no longer matches its retained approval target before initial entry, authorized-phase recovery or capacity retry
- **THEN** every path refuses new Apply prompt admission and requires the applicable current planning and configured authorization evidence

#### Scenario: Captured schema changes during a capacity wait

- **WHEN** a full-spec execution gains capacity after its captured schema definition or resolution inputs have changed
- **THEN** it reports the schema conflict before new prompt submission and preserves its retained claim and recovery identities

#### Scenario: Required plan approval is missing or rejected

- **WHEN** an otherwise prepared Apply execution lacks its configured current plan approval or that approval was rejected
- **THEN** initial entry, phase recovery and capacity retry all preserve the approval gate without submitting a new Apply prompt

#### Scenario: Lightweight work has no OpenSpec setup

- **WHEN** lightweight work has its approved short scope and satisfies its captured execution policy
- **THEN** Apply preparation retains that scope contract without requiring full-spec artifacts or initializing OpenSpec

### Requirement: Shared preparation preserves distinct continuation authority

Apply preparation SHALL preserve the existing distinction between new turn authorization, recovery of uncertain native admission, paused continuation and separately authorized correction. An existing admitted prompt MUST be reconciled under its original identity. Research and synchronization routes SHALL retain their own next action instead of becoming fresh Apply admission.

#### Scenario: Native admission succeeded before response loss

- **WHEN** recovery discovers that the retained worker prompt was already admitted
- **THEN** it observes that prompt under its original session and identity without submitting a replacement because preparation was retried

#### Scenario: Paused native execution resumes

- **WHEN** an explicitly authorized resume continues a suspended worker prompt
- **THEN** the original session and prompt continue under the existing capacity and control gates rather than being replaced by a new Apply turn

#### Scenario: Correction requires a new turn

- **WHEN** current policy separately authorizes an in-scope correction after failed verification or Review
- **THEN** preparation enforces the applicable approved content while preserving the correction's own authorization, budget and fresh prompt identity

#### Scenario: Synchronization or research selects another next action

- **WHEN** the controller selects synchronization verification or research continuation under its existing policy
- **THEN** shared preparation preserves that selected action without admitting an additional Apply worker
