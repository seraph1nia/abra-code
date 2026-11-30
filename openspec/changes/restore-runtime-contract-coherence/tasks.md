# Tasks

## 1. Establish the six failure baselines

- [x] 1.1 Preserve focused reproductions of stale expired/invalid waits, interrupted verifier cleanup, research semantic refusal, missing actor browser guidance, screenshot contamination and protected-branch response decoding. Reuse the audit baseline at `2064521` where applicable; turn each failure into coverage at the owning interface rather than repeating an implementation-shaped assertion.

Optional hint: the audit's routine checks passed with 655 tests and two skipped, so a green existing suite does not distinguish these failures. [Worker report tests](../../../packages/runtime/tests/unit/worker-reports.test.ts), [planning transfer tests](../../../packages/agents/tests/unit/sandbox-plan.test.ts) and the [forge fixture](../../../packages/runtime/tests/e2e/forge.mjs) provide useful existing seams.

## 2. Current obligations agree across commands and observations

- [x] 2.1 Make a previous-generation waiting, expired or invalid wait unable to strand authorized current work after control/revision and restart, while a current unresolved wait still requires its existing disposition. Preserve historical generation and evidence.
- [x] 2.2 Make selected task detail, aggregate attention and execution reconciliation agree on active waits from the same retained state, using one owned interpretation as chosen in the proposal. Show that historical waits remain inspectable without appearing as current action.

Optional hint: [recheckCurrent](../../../packages/runtime/src/workflow/obligations.ts) skips non-waiting statuses before its generation check and later counts them as blockers; [supersedeWait](../../../packages/runtime/src/workflow/obligations.ts) rejects an old generation. [Projections](../../../packages/runtime/src/visibility/projections.ts) and [task attention](../../../packages/contracts/src/visibility/attention.ts) currently select waits separately.

## 3. Verifier custody survives cancellation and restart

- [x] 3.1 Make verifier custody recoverable from provisioning through cleanup. Cover creation followed by cancellation, a lost provisioning response or failed identity persistence: restart reconciles the original durable intent before activation or replacement. After activation, cancellation/timeout/shutdown establishes confirmed quiescence or actionable unconfirmed cleanup; ordinary command and cleanup failures retain distinct evidence.
- [x] 3.2 Prove cleanup can record the exact resource's confirmed outcome after its initiating generation/operation is superseded, while old command results cannot become verification authority and independently committed fields survive. Enforce the proposal's separate cleanup/result authority decision without adding a generic ownership bypass.
- [x] 3.3 Make restart and a later operation resolve earlier unresolved verifier custody before replacement. Cover lost retirement acknowledgement, actor-identity conflict and uncertain command admission without blind command replay; preserve writer pause, provisional history and exact prompt continuation.

Optional hint: [verifyRemote](../../../packages/runtime/src/sandbox/verifier.ts) cleans up after `Effect.result`, which does not turn interruption into an ordinary result. A finalizer alone is insufficient: [owned record commits](../../../packages/runtime/src/storage/store.ts) reject superseded generations/operations. [Assignment lifecycle](../../../packages/runtime/src/sandbox/lifecycle.ts) owns a different writer/history protocol and must retain that responsibility.

## 4. Report refusals become recoverable worker outcomes

- [x] 4.1 Make research acceptance/base errors and existing supported report refusals return correlated rejected outcomes with stable codes and bounded clearing guidance, so the current worker can correct its next call. Use explicit safe semantic classification at command origins as chosen in the proposal; remove the transport-maintained code allowlist without substituting inferred message/prefix matching.
- [x] 4.2 Prove native actor/mailbox delivery preserves refusals and successful effects through lost answers and restart. Changed input under one call identity remains refused; a worker invalidated during slow validation receives no protected result. Unmarked failures, authorization/provenance errors, defects and uncertain storage/transport retain their classifications and replay constraints.

Optional hint: [Reports.submit](../../../packages/runtime/src/reporting/reports.ts) emits `REPORT_ACCEPTANCE` and `REPORT_BASE`; [report dispatch](../../../packages/runtime/src/sandbox/report-channel.ts) currently answers only enumerated codes. [WorkerMailbox](../../../packages/agents/src/worker-mailbox.ts) retains pending requests until answered, while [the actor tool adapter](../../../packages/agents/src/sandbox-worker.ts) presents the outcome to the worker. Exercise that entire reply path, not only the dispatcher.

## 5. Actor capabilities and browser evidence have one source

- [x] 5.1 Make the shipped actor expose the installed portable browser skill for Explore, Apply, Review and Research using the existing owned skill selection. Cover actual actor registration and explicit-requirement admission; preserve native IDs/content, local guidance, Supervisor-only exclusions and ordinary non-browser admission without adding tool authority or new feature transports.
- [x] 5.2 Make new browser guidance, native screenshot reading and retained evidence capture agree on a session-owned directory outside the checkout. In a disposable repository with no AbraCode ignore rules, prove screenshots neither invalidate Explore planning nor enter Apply candidates; unrelated source changes still participate in validation.
- [x] 5.3 Prove session isolation, narrow read permissions, traversal/symlink refusal and supported legacy capture recovery. Existing prompt/assignment identities and published evidence survive upgrade; legacy in-checkout scratch conflicts produce an explicit preserving recovery action rather than automatic file movement/deletion, fallback search or blanket ignore rules.

Optional hint: [skillNames(false)](../../../packages/agents/src/skills.ts) already contains portable browser/memory guidance, while [actor registration](../../../packages/agents/src/sandbox-worker.ts) has a shorter independent list. Screenshot paths are independently encoded in [context](../../../packages/runtime/src/workflow/worker-context.ts) and [actor capture](../../../packages/agents/src/sandbox-worker.ts). [Native permissions](../../../packages/agents/src/policy.ts) and [owned file reads](../../../packages/agents/src/worker-file.ts) must agree with the selected path. Follow [supported native interfaces](../../../docs/supported-apis.md) for registration and permission changes.

## 6. Forge observation matches its declared policy

- [x] 6.1 Make readiness request and decode complete protection policy from responses containing exactly the selected fields. Cover legacy linear history, required approving review, no legacy rule, malformed/missing policy fields and existing exact-head/check gates. Fixtures must fail to provide omitted fields, so removing a consumed query field breaks the regression rather than remaining green.

Optional hint: [protectionQuery](../../../packages/runtime/src/git/readiness.ts) omits two fields required by [ProtectionSchema](../../../packages/runtime/src/git/forge.ts); the [recording forge](../../../packages/runtime/tests/e2e/forge.mjs) currently supplies both regardless of the selection. Extend existing forge acceptance without calling or pushing to a user remote.

## 7. Affected command interfaces remove caller knowledge

- [x] 7.1 Make affected report, Review and obligation command/provenance interfaces usable without importing their concrete implementation classes or supplying an entire controller. Native report/tool adapters use the owning ports; Review/report commands no longer take a forwarding trip through execution orchestration. Preserve external tool names, inputs, result shapes and controller gates.
- [x] 7.2 Remove redundant affected forwarding/dependency declarations and record a before/after owner-and-caller map showing which ordering rules, classifications and resource interpretations disappeared from callers. Retain meaningful cross-owner orchestration and required shutdown behavior. A simpler implementation that satisfies every accepted behavior earns this task; relocating the same graph or adding pass-through adapters does not.

Optional hint: [public-api.ts](../../../packages/runtime/src/workflow/public-api.ts) derives report/obligation contracts from implementation classes and groups Review commands into execution; [Controller](../../../packages/runtime/src/workflow/controller.ts) and [Advancement](../../../packages/runtime/src/workflow/advancement.ts) both forward them. Scope this cleanup to the owners/callers changed above rather than turning it into a separate rewrite.

## 8. Verify the combined change against final source

- [x] 8.1 Run focused regressions after each changed behavior and preserve the existing concurrency, lost-acknowledgement, approval, capacity, candidate consistency, pause/history and stale-result coverage. Update ownership, browser-location and recovery documentation to match the actual interfaces and clearing actions.
- [x] 8.2 Extend and run disposable native actor/browser journeys with the final worker image/template and controller source: load browser guidance and read/retain a screenshot through the real worker tools, complete Explore/Apply with clean content, return a research refusal that the worker can correct, and interrupt/restart an active verifier without losing custody. Retain source/image/template identities, results, screenshots/snapshots and cleanup evidence through the verification recipe; unavailable prerequisites leave these journeys explicitly unverified.
- [x] 8.3 Run `pnpm check`, `pnpm test:all` and `pnpm exec openspec validate restore-runtime-contract-coherence --strict` on the completed change. Record final source and results, distinguish routine tests from opt-in native actor proof, and rerun only evidence invalidated by later edits. Use disposable local repositories and remotes; do not restart the operator service or silently substitute a paid provider.

Optional hint: [testing](../../../.agents/skills/testing/SKILL.md), [verification recipe](../../../docs/verification/README.md) and [worker-history acceptance](../../../docs/verification/worker-history.md) identify the existing suites and evidence runner. Build/publish a task-owned updated template for changed actor assets; an earlier image or audit result cannot prove final shipped behavior.
