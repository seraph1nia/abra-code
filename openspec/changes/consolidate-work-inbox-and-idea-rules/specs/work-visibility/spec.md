# Spec Delta

## ADDED Requirements

### Requirement: Recover a stale Inbox link using the current operator Inbox

The operator Inbox SHALL use the same set of actionable forms as the workspace search and Inbox count. A fallback from an obsolete form link SHALL open a current form at its normal destination, including when the remaining form has no task checkpoint. Stale forms may provide context and SHALL be excluded from actionable forms.

#### Scenario: The remaining decision is a standalone form

- **WHEN** an operator follows a stale Inbox link and the only actionable form is an active standalone form
- **THEN** the panel offers that form and its link opens the same bound editor as workspace search
- **AND** the stale form contributes no pending action to the badge.

#### Scenario: A bound task decision coexists with a permission

- **WHEN** a task has both a retained obligation and its active bound form and an independent permission is pending
- **THEN** the Inbox counts the task decision once and counts the permission separately
- **AND** the task form opens the bound task editor, the permission opens its own editor, and other owners' obligations remain visible as context.

#### Scenario: Contradictory checkpoint data

- **WHEN** a settled approval receipt contradicts the recorded operator response
- **THEN** the controller rejects that receipt during decoding.

### Requirement: Preserve the two paging positions in Ideas

The Ideas view SHALL offer accessible previous and next actions for filtered search and linked work. Each view SHALL navigate according to its own continuation and expose only available actions for navigation.

#### Scenario: Return to a filtered idea page

- **WHEN** the operator filters Ideas, advances to a later page, opens an idea and returns to the list
- **THEN** the same filters and cursor page are restored and Previous returns to the preceding results.

#### Scenario: Browse linked work within an idea

- **WHEN** an idea has more accepted issues than fit on one page and the operator advances then returns
- **THEN** each action shows the corresponding page of linked work for that idea and preserves the surrounding Ideas search.
