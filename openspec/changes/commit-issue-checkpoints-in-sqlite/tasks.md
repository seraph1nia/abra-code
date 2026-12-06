# Tasks

## 1. Move the local transaction boundary

- [ ] 1.1 Map claim, block, resume and closure to their exact issue mutations, controller checkpoints and graph events. Define the SQLite schema and ownership for issue-bound executions, including preclaim capacity reservations, revisions, generations and operation identities.
- [ ] 1.2 Implement each local transition in one transaction on the work database. Route issue execution reads, listings, capacity checks, diagnostics and lifecycle writers through that store. Preserve revision fences, post-commit invalidation and consistent snapshots. Keep non-issue setup and native execution resources under their existing owners.
- [ ] 1.3 Remove pending issue-status reflection, startup replay and native issue-execution fallback. Require explicit disjoint fresh state at cutover and verify exclusive controller custody before monitors, provider calls or mutations. Reject legacy, corrupt or ambiguously owned state without erasing it.

## 2. Prove interruption and contention behavior

- [ ] 2.1 Interrupt either side of each local commit and reopen from a second process. Assert a complete former or new state, one logical event on retry, and correct capacity before and after claim. Race two writers, a stop and a late worker report to exercise ownership fences.
- [ ] 2.2 Verify a fresh-install restart, a live older controller on overlapping resources, and uncertain external publication against a disposable Git remote. Preserve reconciliation by remote postcondition. Replace half-commit replay tests with transaction-boundary cases and rerun verification continuation through its public entry points.
