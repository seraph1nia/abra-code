# Tasks

## 1. Accept only output from the assigned source

- [x] 1.1 New Review reports are accepted only after the actual actor HEAD and source match the adopted candidate and current authority is rechecked. Cover tracked/staged/unignored changes made after reading all diff pages, changed HEAD, unavailable actor, assignment changes, preserved dirty files, deliberate repair and accepted duplicate replay. See [Review acceptance scenarios](specs/worker-engineering/spec.md#requirement-new-review-reports-match-the-actual-actor-checkout).

  Optional hint: [reviewReport](../../../packages/runtime/src/workflow/checks.ts) currently fingerprints controller objects; the existing actor `workspace` RPC in [sandbox-worker](../../../packages/agents/src/sandbox-worker.ts) and Research [assertClean](../../../packages/runtime/src/sandbox/coding-workspace.ts) already check actor HEAD and tree. Reusing that boundary avoids another validation protocol, but its private-index `workingTree` does not detect staged-only differences. Include the actual index: stage changed bytes, restore only the working file to HEAD, and verify refusal for Review and Research. Keep remote observation outside short coordination and recheck identity before committing the receipt.

- [x] 1.2 Explore source/HEAD changes and dirty Research source still refuse accepted output, while ignored dependency caches and experiments outside the source checkout remain usable. Preserve conflicts and prove clean recovery and Research report replay. See [planning output boundaries](specs/worker-policy/spec.md#requirement-preserve-role-boundaries-and-controller-checkpoints) and [Research scenarios](specs/work-policies/spec.md).

  Optional hint: [plan-transfer](../../../packages/agents/src/plan-transfer.ts) compares Git trees, and [report publication](../../../packages/runtime/src/reporting/reports.ts) already invokes the Research workspace check. Keep Git's tracked, staged and unignored-file semantics; this is trusted-process acceptance, not a promise to detect every transient filesystem write.

## 2. Permit local investigation without widening controller authority

- [x] 2.1 Fresh Explore, Review and Research admissions can run ordinary Git inspection, a diagnostic script, documented dependency preparation, a scoped test and agent-browser in their sandbox; Apply keeps development access. Explicit denials, native edit scope, forbidden management calls, stale callers and Supervisor/Lead restrictions remain enforced. See [role boundaries](specs/worker-policy/spec.md#requirement-preserve-role-boundaries-and-controller-checkpoints), [local setup](specs/worker-engineering/spec.md#requirement-investigation-setup-stays-local-to-the-assigned-sandbox) and [browser shell](specs/browser-cli/spec.md).

  Optional hint: [policy.ts](../../../packages/agents/src/policy.ts) owns both native permission projection and role checks. [role-policy tests](../../../packages/runtime/tests/unit/role-policy.test.ts) currently assert the browser-only resources; update intentional policy expectations while preserving negative authority coverage. The proposal deliberately avoids a new shell parser or policy registry.

- [x] 2.2 Policy rollout preserves historical captures and authored denials, reconciles uncertain prompts without replay and gives incompatible retained work a concrete fresh-admission repair. Expanded permissions are refused when the actor cannot perform required output validation. See [retained-admission scenarios](specs/worker-policy/spec.md#requirement-broader-sandbox-permissions-respect-retained-admission-authority).

  Optional hint: [worker-context](../../../packages/runtime/src/workflow/worker-context.ts) rejects policy-hash drift. The denial extraction in [policy.ts](../../../packages/agents/src/policy.ts) currently slices profile permissions using the current baseline length; prove earlier explicit denials survive changed baseline resources/order. [sandbox runtime](../../../packages/runtime/src/sandbox/runtime.ts) and [workspace config](../../../packages/runtime/src/sandbox/workspace.ts) both project permissions. Preserve the existing image/template and native admission identities rather than inventing a second registry.

- [x] 2.3 Apply local commits and remaining working changes survive candidate adoption under the assigned ancestry and approved contract, with unchanged-base and unrelated-history submissions still refused. See [local commit scenario](specs/worker-policy/spec.md#scenario-apply-makes-local-implementation-commits).

  Optional hint: [candidateBundle](../../../packages/agents/src/sandbox-git.ts) already accepts descendant commits and collects remaining changes; [adoption](../../../packages/runtime/src/sandbox/adoption.ts) owns controller validation. Prefer preserving the existing behavior with regression proof over introducing another commit workflow.

- [x] 2.4 Native edits permit internal symlinks and linked parent directories, including a missing final file, while rejecting escaping chains, loops, protected requested/resolved paths and Explore targets outside its change. Apply the decision to every patch/move path and preserve strict screenshot/trace capture. See [symlink scenarios](specs/worker-policy/spec.md#requirement-native-edits-follow-only-symlinks-contained-in-writable-scope).

  Optional hint: [actor edit checks](../../../packages/agents/src/sandbox-worker.ts) reject every symlink today. [readOwned](../../../packages/agents/src/worker-file.ts) deliberately has stricter evidence rules and must not inherit the source-edit relaxation. Native patch/move path behavior needs evidence from the pinned runtime rather than assumptions about resource names.

## 3. Explain refusals and supported recovery

- [x] 3.1 Tool, permission and report refusals distinguish role/tool limits, stale assignment, path escape, changed output and incompatible policy with stable codes, safe explanations and usable next actions. Lost-response replay preserves those diagnostics without duplicate effects or unrelated identity/credential disclosure. See [refusal scenarios](specs/worker-policy/spec.md#requirement-guard-refusals-identify-the-restriction-and-valid-recovery).

  Optional hint: [sandbox-worker](../../../packages/agents/src/sandbox-worker.ts) currently throws a generic assignment error; [tool-boundary](../../../packages/agents/src/tool-boundary.ts) and [report-channel](../../../packages/runtime/src/sandbox/report-channel.ts) already support structured errors and retained responses. Check action versus reason transport through the real adapter, including existing [sandbox-worker tests](../../../packages/agents/tests/unit/sandbox-worker.test.ts).

- [x] 3.2 Shipped role, execution, browser and verification guidance agree about local shell use, routine dependency setup, scratch experiments, Apply commits and accepted output. A short recovery table routes each refusal to a valid existing action without adding an approval step, skill prerequisite or controller authority. See [procedure scenarios](specs/worker-policy/spec.md#requirement-reusable-procedures-have-one-owned-source).

  Optional hint: Update the owned [role and skill assets](../../../packages/agents/assets) and current claims in [supported APIs](../../../docs/supported-apis.md), [instruction ownership](../../../docs/openspec.md) and [sandbox verification](../../../docs/verification/sandbox-lightweight.md). Preserve historical acceptance records as history; do not customize generated OpenSpec workflow bodies or claim old captures received new guidance.

- [x] 3.3 Contributors can discover a concise `guard-policy` skill from AGENTS.md, follow its owner/test map for a policy edit and distinguish contributor guidance from runtime procedures. Worker bundled inventories and prerequisites remain unchanged by this new skill. See [contributor guidance scenarios](specs/worker-policy/spec.md#requirement-contributors-can-discover-guard-ownership-and-verification).

## 4. Verify the behavior across real boundaries

- [x] 4.1 Focused regressions demonstrate the positive local actions and negative output/authority/replay cases above through the actual policy, actor hooks, Git transfer and report acceptance boundaries. Existing plan/delivery approvals, task completion, correction budgets, diagnostic-turn restrictions, evidence containment and retirement checks still pass.

  Optional hint: Start with [sandbox-worker tests](../../../packages/agents/tests/unit/sandbox-worker.test.ts), [sandbox-plan tests](../../../packages/agents/tests/unit/sandbox-plan.test.ts), [role-policy tests](../../../packages/runtime/tests/unit/role-policy.test.ts), [policy baseline tests](../../../packages/runtime/tests/unit/agent-policy-baseline.test.ts), [sandbox-channel tests](../../../packages/runtime/tests/unit/sandbox-channel.test.ts) and the existing worker-report/checkpoint and retained-context regressions. Use `pnpm test:one <file>` while editing; choose additional files only for the boundary exercised.

- [x] 4.2 A disposable native journey using the pinned OpenCode 2.3.0 worker image demonstrates broader commands for all worker roles, actual native symlink edits, Apply commit adoption, dirty Review/Research refusal and valid clean reports, plus stale/management refusals. Retain commands, expected/observed results, revision/image identity and cleanup evidence through the existing [verification recipe](../../../docs/verification/README.md); never push fixture repositories to user remotes. Record any unavailable native prerequisite explicitly rather than substituting unit proof for acceptance.

  Optional hint: The current entry points are [extended/native.test.ts](../../../packages/runtime/tests/extended/native.test.ts), [extended/actor-connection.test.ts](../../../packages/runtime/tests/extended/actor-connection.test.ts) and the sandbox journeys. Older browser-only API evidence describes 2.0.28 and is not proof of the new behavior.

- [x] 4.3 The finished implementation passes `pnpm check` and `pnpm test:all`, and this change passes strict OpenSpec validation. Retain results and material limitations; rerun only checks invalidated by subsequent edits.

- [x] 4.4 Align the main Research contract and intake guidance with the shipped scratch experiment workflow, including a performance investigation example.

Before accepting a task, check whether a simpler implementation can meet every referenced scenario and still earn its checkbox. The required mechanisms are the existing authoritative policy, actor isolation and controller acceptance boundaries named in the proposal; helper structure and editing sequence remain implementation choices.
