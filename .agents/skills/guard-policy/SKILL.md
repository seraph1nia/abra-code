---
name: guard-policy
description: Change or diagnose AbraCode worker permissions and guard refusals while keeping actor execution, assignment ownership and controller acceptance consistent. Contributor guidance for developing AbraCode.
---

# AbraCode guard policy

Identify the refused boundary before changing it. Routine worker sandbox commands are allowed; skills do not grant controller authority. Use the existing refusal code and current assignment evidence rather than retrying another tool spelling or disabling a gate. Runtime procedures belong in `packages/agents/assets/skills/`, not this contributor skill.

Paths below are relative to the repository root.

| Concern                                               | Owner                                                                                                           | Useful proof                                                                                               |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Role ceilings, native permissions and policy identity | `packages/agents/src/policy.ts`                                                                                 | `packages/runtime/tests/unit/role-policy.test.ts`, `agent-policy-baseline.test.ts`                         |
| Captured profile validation and authored denials      | `packages/agents/src/contracts.ts`, `policy.ts`                                                                 | `packages/agents/tests/unit/agents.test.ts`                                                                |
| Actor native edit/tool guards and patch moves         | `packages/agents/src/sandbox-worker.ts`, `worker-write.ts`                                                      | `packages/agents/tests/unit/sandbox-worker.test.ts`                                                        |
| Actor HEAD, real index and source tree                | `packages/agents/src/sandbox-git.ts`                                                                            | Same actor tests; `packages/runtime/tests/unit/candidate-finishing.test.ts`                                |
| Controller assignment and generation                  | `packages/runtime/src/sandbox/assignments.ts`, `opencode/session-authority.ts`, `workflow/worker-assignment.ts` | `packages/runtime/tests/unit/assignment-resolver.test.ts`, `native-message-admission.test.ts`              |
| Accepted Review/Research output                       | `packages/runtime/src/workflow/checks.ts`, `sandbox/coding-workspace.ts`, `reporting/reports.ts`                | `candidate-finishing.test.ts`, `worker-reports.test.ts`, `sandbox-policy.test.ts` under runtime unit tests |
| Planning and candidate boundaries                     | `packages/agents/src/plan-transfer.ts`, `packages/runtime/src/sandbox/adoption.ts`                              | Agent `sandbox-plan.test.ts`, runtime `candidate-adoption.test.ts`                                         |
| Automatic diagnostic turns                            | `packages/runtime/src/workflow/attention.ts`, `opencode/session-authority.ts`, tool definitions                 | Existing attention/diagnostic and tool authority tests                                                     |

Keep the authoritative policy, projected profile/session permissions and actor enforcement in agreement. Native file tools retain role scopes and check lexical and resolved protected paths. Patch checks include every hunk and move destination. Shell is trusted execution inside a disposable actor, not a read-only filesystem boundary. Strict screenshot/trace capture uses `worker-file.ts` and does not inherit source-edit symlink relaxation.

Explore leaves only its assigned planning delta and retains source HEAD. Apply may commit local descendants of its assigned base. Review and Research must match assigned HEAD, actual index and tracked/unignored source when new output is accepted; ignored caches are permitted. A private Git index built from working bytes misses staged-only changes: stage an edit, restore only the working bytes, then prove refusal. Preserve conflicts for deliberate repair. Review's own commands supplement independent controller checks.

Changing a permission baseline changes compatibility. Require the current baseline before admission. Preserve incompatible profile bytes and revisions for inspection. Apply explicit authored denials from valid captured profiles. Observe uncertain native admissions before an explicit new turn; never replay an admitted prompt or relabel historical guidance. Expanded admissions require the actor's current guard-version witness through the existing inventory RPC. Older actors need explicit assignment/template recovery.

Keep workers separated from host credentials, management endpoints, plan/delivery approvals, correction budgets and resource retirement. Native completion and loaded skills are not checkpoint receipts. Refusals should expose a stable code, safe reason and valid existing next action; keep report `action` metadata intact through mailbox replay. Transport/storage failures must retain their failure semantics rather than becoming accepted or duplicated work.

Update owned role/execution/browser/engineering guidance with behavior changes, preserving native `abra-*` IDs. Do not edit the generated OpenSpec workflow bodies or bundle this skill into worker prerequisites. Read `docs/openspec.md` for instruction ownership and `docs/supported-apis.md` before changing native integration.

Use the [testing skill](../testing/SKILL.md) for focused and final checks. Native acceptance follows `docs/verification/README.md` and the disposable runner in `scripts/sandbox/acceptance.py`; use temporary repositories and retained evidence, never user remotes. Validate positive local actions together with stale/management/output refusals through the actual boundary being changed.
