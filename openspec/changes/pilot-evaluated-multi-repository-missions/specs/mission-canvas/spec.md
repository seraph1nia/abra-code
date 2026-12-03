# Spec Delta

## Purpose

Make a multi-repository mission understandable through a stable read-only workspace view of authoritative campaign, issue, checkpoint and delivery evidence.

## ADDED Requirements

### Requirement: Open a durable campaign destination

An authorized user SHALL open a campaign through a stable workspace link that survives reload and controller restart. The destination SHALL retain the campaign identity and supported selection while preserving the existing chat draft and navigation history. Unknown or foreign campaign references MUST NOT expose another cell's identity or content.

#### Scenario: Another team member opens the mission link

- **WHEN** an authorized member opens a copied link to the campaign and selected stage
- **THEN** the same campaign and stage are shown after reload without requiring a reconstruction of the conversation

#### Scenario: A foreign-cell link is opened

- **WHEN** a signed-in user requests a campaign belonging to a different cell
- **THEN** the response reveals no campaign details and browser history does not restore the foreign view or draft

### Requirement: Explain the mission and its next clearing action

The canvas SHALL expose the goal, acceptance criteria, repositories, ordered stages, member dependencies and observed progress. Each blocker SHALL identify its owner or dependency, supporting evidence and next clearing action. Aggregate progress MUST NOT equate worker completion, delivered code, accepted compatibility and completed cleanup.

#### Scenario: Migration is delivered but compatibility fails

- **WHEN** migration members have delivered while a stage compatibility check fails
- **THEN** the canvas shows the preserved deliveries, failing input combination, blocked next stage and responsible clearing action

#### Scenario: An unresolved decision has a later status message

- **WHEN** another progress event follows a pending human-owned decision
- **THEN** the decision remains visible independently of message ordering and includes its exact existing decision destination

### Requirement: Keep the canvas observational

Canvas reads, navigation and generated presentation SHALL NOT admit workers, run checks, settle forms or authorize delivery. Decision links SHALL use existing content-bound forms through Abra. Worker control SHALL remain under existing controller routes; no canvas success label or diagram edge SHALL establish authority.

#### Scenario: User selects a pending approval

- **WHEN** a user follows a plan or delivery decision link from the canvas
- **THEN** the existing exact-bound form is opened without submitting an answer or treating navigation as approval

#### Scenario: Canvas is refreshed repeatedly

- **WHEN** a user opens, reloads or reconnects the campaign view
- **THEN** no native prompt, command verification or lifecycle transition is admitted as an observation side effect

### Requirement: Retain evidence identity and freshness

The canvas SHALL link each compatibility or delivery observation to its stage, exact revision vector and applicable receipt, with observation time and availability. Historical receipts SHALL retain their own identities. Disconnection, malformed evidence and failed native reads MUST preserve valid surrounding content without implying current success or idle state.

#### Scenario: Service disconnects while a stage runs

- **WHEN** the observer loses its stream
- **THEN** the last valid view remains visibly stale and reconnect obtains current state without replaying work

#### Scenario: A historical check is selected after a new check

- **WHEN** a user follows an older compatibility receipt
- **THEN** the historical source vector and outcome are shown rather than silently resolving to the newest stage check

#### Scenario: One receipt is malformed

- **WHEN** a single compatibility record cannot be decoded
- **THEN** its unavailable diagnostic is localized and valid goals, member issues and decisions remain usable

### Requirement: Preserve accessible navigation and bounded reads

The canvas SHALL support keyboard navigation, meaningful headings and labels, readable dependency relationships and narrow-screen access. A textual stage/member representation SHALL remain usable without interpreting diagram geometry. Reads SHALL be bounded to the selected authorized campaign and MUST NOT inspect unrelated workers to open it.

#### Scenario: User navigates on a phone

- **WHEN** a keyboard or pointer user opens and dismisses a member inspection at a 390-pixel viewport
- **THEN** its content is reachable, focus returns appropriately and the active draft, campaign selection and reading position are preserved

#### Scenario: A large unrelated fleet exists

- **WHEN** one campaign is opened among many unrelated issues
- **THEN** the response bounds member and receipt reads to that campaign and exposes any documented pagination or unavailable coverage

### Requirement: Evaluate comprehension against the existing workspace

The pilot SHALL retain a predeclared comparison using equivalent mission snapshots and questions about goal, blocker, decision and accepted delivery. It SHALL record correctness, time, participant familiarity and order effects. Improvement, regression, inconclusive evidence and unavailable human observations SHALL be distinguishable; automated UI success MUST NOT imply measured human benefit.

#### Scenario: Canvas is faster but hides a critical blocker

- **WHEN** an operator answers faster using the canvas but incorrectly identifies an unaccepted stage as safe to proceed
- **THEN** the comparison retains the critical error and cannot claim an unqualified comprehension improvement

#### Scenario: Only automated browser observations are available

- **WHEN** the browser journey proves navigation and evidence visibility but no independent operator comparison was executed
- **THEN** the report labels human comprehension unmeasured and the canvas promotion recommendation remains inconclusive
