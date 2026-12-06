# Spec Delta

## ADDED Requirements

### Requirement: Reach one human decision from each workspace entry point

Chat, the human Inbox and Work SHALL present consistent ownership, next action, and a common destination for a given task decision. That destination SHALL show the target and consequence with the relevant plan, change, or delivery evidence and its current bound editor. The Inbox SHALL count each outstanding human action once. Machine waits and work awaiting Abra SHALL be distinguishable from actions for the human.

#### Scenario: An approval appears in three places

- **WHEN** a merge decision is announced in Chat and is also discoverable in Inbox and Work
- **THEN** each route opens the same reviewed revision and current approval, the Inbox counts it once, and reading any route leaves the decision pending. Requesting a revision and approving are explicit, distinct actions.

#### Scenario: A decision changes while someone is reading

- **WHEN** a second tab resolves a decision or a new candidate supersedes the revision behind a bookmarked link
- **THEN** all entry points reflect the current state on observation, the obsolete action cannot authorize the new candidate, and the reader can reach the current decision or see it is settled.

#### Scenario: An interrupted response is resumed from a different entry point

- **WHEN** a plan or merge response including any revision feedback has been reserved and its submission or acknowledgement is interrupted
- **THEN** the operator can recover the exact pending answer after reload or observe its existing outcome. If another native surface supplied the opposite answer, the controller holds the dependent phase and the reader explains how to obtain a fresh explicit decision. Neither outcome may silently override the other. Existing native-only approvals with no contrary reservation remain valid under their original bindings.

#### Scenario: Other work and generic permissions remain accessible

- **WHEN** the workspace has a generic native permission, a lead proposal awaiting Abra, and a routine CI wait
- **THEN** the permission remains directly answerable with its resource and choices, and the other items retain their true owner. Existing Attention and task bookmarks, selected evidence and an unsent Chat draft survive navigation to the new presentation. GitHub inventory and private Thoughts remain reachable through their existing access boundaries.

### Requirement: Explain an explicit return using retained evidence

For a completed supported absence, Abra SHALL offer one briefing for that interval. It SHALL identify evidenced completions within the interval, outstanding human decisions across the selected work regardless of age, and current ongoing or queued work. The leading recommendation SHALL give its deciding fact and link to the current decision or result when available. Ordinary focus and catch-up retain their current-snapshot semantics.

#### Scenario: Return after work has changed

- **WHEN** one investigation closed during the absence, an older scope question still blocks a dependent, and a third task is waiting for CI
- **THEN** the briefing links the research report, identifies the current scope question and its dependent, and labels CI as an ongoing wait. It identifies any outcomes after the return boundary as outside the interval.

#### Scenario: Outcome history is incomplete or longer than the display

- **WHEN** a closed task lacks a reliable completion time or more in-interval completions exist than fit in a briefing
- **THEN** only known in-interval completions contribute to its interval count. Coverage limits and omitted entries are explicit. A sampled snapshot time or a generic last update is insufficient to date a completion. Delivery and closure are described according to their respective evidence.

#### Scenario: Read the briefing again

- **WHEN** the operator reopens a completed interval after a decision has changed
- **THEN** the interval boundaries remain the same and decisions are rechecked against current evidence. Opening it does not mark outcomes seen, resolve incidents, duplicate prompts, advance work, or grant authorization.
