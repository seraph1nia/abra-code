# Spec Delta

## ADDED Requirements

### Requirement: The task diff covers the writer checkout since the issue base

For an active assignment, Work SHALL show a bounded comparison of the actor's current checkout against the recorded issue base and label a successful read “Live sandbox”. The comparison SHALL include changes across all sessions. Explicitly selecting a session SHALL show that session's native diff. Limits on entries or patch content SHALL be visible.

#### Scenario: The server starts before the repository is imported

- **WHEN** Apply creates an untracked file, stages an edit, edits a tracked file via the shell, then commits some changes and continues editing
- **THEN** successive task diffs show the paths, statuses and patch contents against the original base, including committed and subsequent working changes
- **AND** a clean checkout produces a successful empty comparison even after the actor starts its server before importing the issue source.

#### Scenario: The user selects a single session

- **WHEN** Explore and Apply both changed files and the user switches from the task diff to a session diff
- **THEN** the selected session is identified and its OpenCode diff is displayed, and returning to the task diff restores the comparison against the issue base.

### Requirement: Paused and historical diffs identify their source

Before suspension Abra SHALL attempt to retain a bounded, timestamped comparison from the active writer. While paused or disconnected it SHALL show the most recent valid snapshot as “Last observed” with the observation time, or an explicit unavailable state if none exists. A failed read SHALL never replace a valid snapshot with an empty diff. Submitted and delivered diffs SHALL identify the immutable candidate and actual delivered revision respectively.

#### Scenario: The writer becomes unavailable

- **WHEN** the actor disconnects while Apply has uncommitted work or a pause races with the final diff read
- **THEN** Work identifies the last successful observation and its age, or reports unavailability and the recovery action if there is no observation
- **AND** inspecting the paused issue makes no request that can resume the actor.

#### Scenario: The user opens a historical submission or delivery

- **WHEN** the user inspects a submitted candidate or delivered PR after the writer is suspended or retired
- **THEN** Work reads the retained Git content at the corresponding SHA and displays that revision without contacting any actor
- **AND** delivery records expose the actual PR URL and head SHA.
