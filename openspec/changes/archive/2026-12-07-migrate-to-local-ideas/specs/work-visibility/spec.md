# Spec Delta

## ADDED Requirements

### Requirement: Browse and discuss Ideas inside AbraCode

The workspace SHALL expose Ideas on desktop and phone, through navigation and the command palette. Browsing, filtering by text, tag or date, paging and opening local detail SHALL require zero model calls. Discussing a selection SHALL attach its versioned reference to the editable chat draft and require explicit submission.

#### Scenario: Browse on a phone with zero repositories

- **WHEN** the operator opens Ideas, filters by a tag, opens an idea from a later page and goes back
- **THEN** the view shows the local original and returns to the filtered results without starting a conversation or creating work
- **AND** a storage error gives a retryable failure distinct from an empty collection

#### Scenario: Two ideas have similar snippets

- **WHEN** the operator chooses the second idea from the palette and attaches it to an existing question
- **THEN** the draft retains its text and identifies the chosen local idea, and sending resolves that exact selection or reports that it is unavailable

### Requirement: Distinguish accepted wording from a live source

Source cards SHALL display the issue’s accepted wording and open its local idea in the current workspace.

#### Scenario: Inspect work linked to a local idea

- **WHEN** the operator opens Used in work for a local idea that was accepted for a task
- **THEN** they can open the exact authorized issue and see its captured wording independently of any live preview

## REMOVED Requirements

### Requirement: Browse personal thoughts directly in the workspace

**Reason**: Workspace Ideas replaces the Memos notebook and uses the existing SQLite work graph.

**Migration**: Use the Ideas workspace and ordinary issue intake. Existing notebooks remain under their original owner.

### Requirement: Discuss a selected memo in the existing Abra conversation

**Reason**: Workspace Ideas replaces the Memos notebook and uses the existing SQLite work graph.

**Migration**: Use the Ideas workspace and ordinary issue intake. Existing notebooks remain under their original owner.
