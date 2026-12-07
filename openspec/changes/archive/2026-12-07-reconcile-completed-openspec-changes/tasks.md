# Tasks

## 1. Determine archive order

- [x] 1.1 Freeze the starting inventory of completed, unarchived changes with task completion and implementation evidence. Exclude active implementations and incomplete work. Map each delta by capability and requirement title to its predecessors, replacements and other changes that edit it.
- [x] 1.2 Resolve the Memos-to-Ideas transition across capability names, the old report-diagram default, campaign pilots and automatic reminders against accepted, implemented behavior. Identify an owner and explicit retirement for displaced requirements or record a blocker with the precise decision needed.

## 2. Reconcile and verify the cohort

- [x] 2.1 Sync and archive ready changes using the supported OpenSpec workflow, in dependency order within each group. Inspect each resulting main-spec diff and preserve archive history. Process independent groups even if another group is blocked.
- [x] 2.2 Strictly validate each touched change and resulting specification, run repository-wide OpenSpec validation against its baseline, and spot-check the four known conflict areas against their owning implementation. Resolve regressions introduced by reconciliation.
- [x] 2.3 Compare the final inventory to the frozen cohort. Account for each entry with its archive path and reconciled capabilities or the exact unresolved conflict and owner. Confirm the active inventory still includes unfinished changes.

The [frozen inventory](inventory.md) accounts for all 59 items. It links 57 verified archives and two pending changes with strict validation blockers. Canonical Ideas, report diagrams, campaign retirement and explicit follow-up were checked against their owning implementation. The unfinished changes outside the cohort remain active.
