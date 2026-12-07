# Deepen controller evidence and report coordination

## Outcome

Keep unrelated work controllable during slow worker reports, and concentrate the ordering and evidence interpretation needed for safe replay, Apply admission and publication. Deliver the four outcomes below in order.

## Scope and choices

- **Report coordination:** remove slow actor, Git, compiler, publication and lock waits from global coordination. Existing command modules own replay, effect/receipt commits and stale-result rejection; transport adapters retain provenance and wire handling. Preserve current question decisions and original progress timestamps. Atomic delivery receipts accompany stateful mutations; repeatable reads and immutable publication retain their own semantics and identities. Removing the outer lock alone is insufficient. [Dispatch](../../../packages/runtime/src/sandbox/report-channel.ts), [receipts](../../../packages/runtime/src/sandbox/report-receipts.ts), [progress](../../../packages/runtime/src/workflow/obligations.ts), [coordination rule](../../../packages/runtime/src/workflow/coordination.ts).
- **Research Markdown:** reuse the existing immutable-file module for bounded reads and exclusive publication. Keep research identity, scope, acceptance, generation checks and receipt authority in its current owner; preserve existing paths and supported retained intents. A refused stale receipt can leave preserved bytes without granting acceptance. [Research publication](../../../packages/runtime/src/reporting/reports.ts), [physical file protocol](../../../packages/runtime/src/reporting/report-files.ts).
- **Authorized Apply preparation:** concentrate approved-content preparation shared by initial entry, phase recovery and capacity retry. Keep phase authorization, correction decisions, paused continuation, native admission and uncertain-prompt recovery distinct. [Initial entry](../../../packages/runtime/src/workflow/advancement.ts), [recovery](../../../packages/runtime/src/workflow/execution-recovery.ts), [sessions](../../../packages/runtime/src/workflow/sessions.ts).
- **Candidate evidence:** concentrate fresh interpretation of candidate identity and matching command-check/Review receipts. Keep schema presence, current content consistency and action authorization distinct; archive, delivery and merge retain their own gates. Preserve valid earlier producer assignments while enforcing current action ownership. [Candidate observation](../../../packages/runtime/src/sandbox/objects.ts), [finishing](../../../packages/runtime/src/workflow/finishing/pipeline.ts), [preflight](../../../packages/runtime/src/workflow/finishing/preparation.ts).

Preserve SQLite issue authority, OpenSpec artifact/task authority, OpenCode conversation authority, Substrate actor lifecycle, retained identities, additive record evidence and public wire shapes. Reuse existing adapters and deepen existing modules for locality and caller leverage; add no generic command engine, publication engine, persisted readiness flag or storage migration.

Native stop consolidation is deferred. Preserve the active [history change](../retain-worker-history-and-automate-native-acceptance/proposal.md), including pause without native interruption, provisional history and exact prompt continuation. Actor-incarnation routing, credential changes and UI redesign are outside scope. No demonstrated deadlock or overwrite incident is assumed.

## Acceptance

Deterministic regressions prove unrelated control and pause during stalled reports; concurrent/lost-ack replay across independent controller instances without duplicate effects; late-result refusal; immutable Markdown conflict and interrupted-receipt recovery; equivalent approved-content preparation across the three Apply paths; and candidate mismatches refusing archive/publication/merge. Existing approval, capacity, pause, correction and independent Review behavior survives. Focused checks, required final suites and appropriate disposable native journeys pass with retained evidence.

## Capabilities

- Modified `execution-coordination`: [report concurrency and replay](specs/execution-coordination/spec.md).
- Modified `work-policies`: [research publication and Apply preparation](specs/work-policies/spec.md).
- Modified `delivery-evidence`: [current candidate consistency](specs/delivery-evidence/spec.md).
