# Tasks

## 1. Reports preserve control and replay under concurrency

- [x] 1.1 Retain a focused baseline reproducing controller-lock retention through the actual mailbox report path. A deliberately stalled actor/Git read or diagram preparation must expose whether an unrelated authorized control commit and a pause request can proceed before release; use observable synchronization rather than timing thresholds.
- [x] 1.2 Make slow report work and report-specific lock waiting leave global coordination available. Demonstrate concurrent native-tool/mailbox research submission settles or returns a bounded retry result, and stalled reports cannot prevent unrelated control or pause. Preserve request provenance, transport shapes and recoverable rejection classifications.
- [x] 1.3 Make replay and stateful command effects agree under concurrent delivery, lost acknowledgement and restart, including independent controller instances sharing records. Repeated progress retains its original timestamp/result and evidence once; repeated questions expose the same current decision; changed input under one identity is refused. Keep repeatable reads and immutable publication on their existing semantic identities.
- [x] 1.4 Demonstrate an assignment change during slow report work prevents a late state update or accepted stale answer, without losing independently committed evidence or bypassing pause. Existing command owners must retain this behavior after transport-specific coordination is removed.

Optional hints: [report dispatch](../../../packages/runtime/src/sandbox/report-channel.ts) currently encloses the whole switch in coordination; [progress](../../../packages/runtime/src/workflow/obligations.ts) constructs a fresh timestamp inside its own short commit section, so removing the outer lock alone is insufficient. [Report receipts](../../../packages/runtime/src/sandbox/report-receipts.ts) bind delivery identity and digest. [Mailbox tests](../../../packages/agents/tests/unit/worker-mailbox.test.ts) cover lost acknowledgements; [kernel-lock tests](../../../packages/runtime/tests/integration/file-locks.test.ts) provide independent-process patterns. These are starting points, not a requirement to introduce a shared command processor.

## 2. Research Markdown uses the existing immutable-file seam

- [x] 2.1 Route research Markdown physical publication and bounded reading through the existing immutable-file module, as chosen in the proposal. Preserve report paths, digest/size identity, the 64 KiB bound, scope/base/session checks and receipt authority. Remove the duplicate physical protocol while leaving research acceptance with its current owner.
- [x] 2.2 Prove research publication and recovery for absent destinations, matching bytes with a missing receipt, concurrent conflicting destinations, malformed identity/path, symlink/non-regular files and oversized content. Interrupted or stale receipt commits preserve physical evidence without granting acceptance; supported earlier intents and receipts remain readable under their original identities.

Optional hints: [ReportFile](../../../packages/runtime/src/reporting/report-files.ts) already installs without replacement and runs the owner commit before verified scratch retirement. [Research publication](../../../packages/runtime/src/reporting/reports.ts) still uses an existence check followed by rename. Reuse the live-filesystem invariant coverage in [report-files.test.ts](../../../packages/runtime/tests/unit/report-files.test.ts); add research-owner recovery coverage rather than repeating every physical test through each caller.

## 3. Apply entry and recovery share approved preparation

- [x] 3.1 Concentrate the approved-content preparation required by initial Apply entry, authorized-phase recovery and capacity retry so callers no longer reconstruct its ordering. Through controller commands, show that changed planning/schema inputs and missing or rejected required approvals prevent new prompt admission through every applicable path. Preserve lightweight scope behavior without adding an OpenSpec dependency.
- [x] 3.2 Prove the shared preparation preserves existing next actions: uncertain admission reuses its original prompt, paused resume continues its session/prompt, correction requires its own authority and budget, and synchronization/research does not accidentally launch Apply. Keep native admission, capacity and phase authorization with their existing owners.

Optional hints: the repeated sequence is in [beginApply](../../../packages/runtime/src/workflow/advancement.ts), applying-phase recovery and capacity retry in [ExecutionRecovery](../../../packages/runtime/src/workflow/execution-recovery.ts). [CheckpointEvidence](../../../packages/runtime/src/workflow/authorization.ts) already compares exact plan/approval evidence. [WorkerSessions](../../../packages/runtime/src/workflow/sessions.ts) and [PlanningBaselines](../../../packages/runtime/src/workflow/planning.ts) own different admission obligations; avoid folding them into a generic worker-start module.

## 4. Finishing shares current candidate interpretation

- [x] 4.1 Concentrate the common candidate/check/Review relationship used by archive, delivery and merge preparation. Preserve fresh Git observations and stage-specific checks for archive tree, delivered commit, publication and Review session binding. Callers must retain their own action authorization; no persisted readiness flag is introduced.
- [x] 4.2 Through finishing commands, independently vary candidate ref/head/tree, approved scope, command-check head/completeness/success/retirement, Review head/fingerprint/session and applicable publication bindings. Each mismatch refuses the corresponding effect. A valid earlier producer assignment remains usable with current action authority, while changes between observations or superseded operations refuse publication/merge. Keep full-spec verification, human approval, feedback and forge gates intact.

Optional hints: [submittedContent](../../../packages/runtime/src/sandbox/objects.ts) already resolves retained ref/head/tree identity. The repeated joins are in [Finalization](../../../packages/runtime/src/workflow/finishing/pipeline.ts) and [Finishing](../../../packages/runtime/src/workflow/finishing/preparation.ts). [Evidence projections](../../../packages/runtime/src/workflow/evidence.ts) establish required-field presence only. Reuse disposable real Git fixtures and [candidate-adoption coverage](../../../packages/runtime/tests/unit/candidate-adoption.test.ts); preserve the distinct meaning of retained PR observations.

## 5. Verify the four outcomes together

- [x] 5.1 Update the ownership and verification documentation with the resulting command, file and candidate seams. Show where replay/commit ordering and evidence interpretation now reside, which caller knowledge disappeared, and how existing adapters provide locality and leverage. Confirm supported records, unknown additive fields and wire contracts retain their meaning.
- [x] 5.2 Run focused regressions for the changed report, research, Apply and finishing paths, including the stalled-report/pause interaction with active history work. Preserve provisional pause capture, no native interrupt/cancellation for pause, original prompt continuation and history retirement gates. Record a baseline or explicit failure for unresolved environment limits rather than assuming acceptance.
- [x] 5.3 Run the appropriate disposable full-spec and lightweight native journeys for changed admission, Review, publication and retirement behavior, plus research publication integration against real files/storage and native report transport. Retain identities, receipts, reproduction commands and cleanup evidence using the project verification recipe; fixtures never push to user remotes.
- [x] 5.4 Run `pnpm check`, `pnpm test:all` and strict validation of this change on the completed implementation. Retain results and material limits; after later edits rerun only checks whose evidence is invalidated. Verify this change adds no stop consolidation, actor-routing fix, new engine, storage migration, credentials work or UI redesign.

Optional hints: follow [testing](../../../.agents/skills/testing/SKILL.md), the [verification recipe](../../../docs/verification/README.md) and the active [history proposal](../retain-worker-history-and-automate-native-acceptance/proposal.md). Its [pause regression](../../../packages/runtime/tests/unit/sandbox-history.test.ts) explicitly preserves in-flight native work. Native setup and transport regressions can be selected according to the final touched paths; this checklist does not require unrelated feature acceptance.

## Plan review criterion

Could a simpler implementation meet every accepted scenario and still earn these checkboxes? Yes: choose the smallest changes that concentrate the existing ordering and interpretation. New module names, class counts and a particular helper shape are not acceptance criteria. Reuse existing command owners, adapters and physical primitives wherever they satisfy the required behavior.

## Deferred follow-up

- Reassess shared native stop observations after the worker-history change settles, preserving the distinction between suspension, terminal quiescence and retirement authority.
- Treat actor-incarnation routing, credential lifecycle expansion and any execution-store migration as separately scoped work.
