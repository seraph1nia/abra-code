# Sandbox worker guard verification

Fresh worker admissions permit general sandbox shell commands while keeping native edit scopes, explicit authored denials and controller authority. Source-changing non-Apply experiments use separate scratch copies. Review/Research acceptance includes actor HEAD, the real index and tracked/unignored working files; ignored dependency caches remain usable.

## Focused proof

```sh
pnpm test:one packages/agents/tests/unit/sandbox-worker.test.ts packages/agents/tests/unit/worker-mailbox.test.ts packages/agents/tests/unit/sandbox-plan.test.ts packages/agents/tests/unit/browser-evidence.test.ts
pnpm test:one packages/agents/tests/unit/agents.test.ts packages/runtime/tests/unit/role-policy.test.ts packages/runtime/tests/unit/agent-policy-baseline.test.ts packages/runtime/tests/unit/sandbox-policy.test.ts
pnpm test:one packages/runtime/tests/unit/candidate-finishing.test.ts packages/runtime/tests/unit/candidate-adoption.test.ts packages/runtime/tests/unit/worker-reports.test.ts packages/runtime/tests/unit/research-publication.test.ts packages/runtime/tests/unit/native-message-admission.test.ts
```

Actor-hook tests use temporary repositories and the actual worker plugin/mailbox. They permit contained symlinks, linked parents and missing leaves; refuse escaping/protected paths, loops, patch moves and stale sessions; preserve strict evidence capture; and return report recovery through native `metadata.action` after lost-response replay. Workspace tests stage changed bytes, restore only the working file and prove that the dirty real index still refuses acceptance for Review and Research. Dirty files remain preserved for deliberate repair. Ignored dependencies remain usable.

Controller tests exercise actual Review acceptance with the workspace adapter, dirty/unavailable refusal, accepted receipt replay and an assignment change during asynchronous work. Research repeats an identical accepted report without actor access or publication changes. Policy tests retain older canonical profile bytes and authored denials while rejecting old policy identities for fresh work; old actor inventories lack the required version witness. Candidate adoption retains Apply's local commit plus later working/untracked changes and refuses unrelated history or an unchanged base.

## Native proof

Use the [disposable acceptance recipe](README.md) with a worker image built from this checkout:

```sh
pnpm sandbox:acceptance --gateway-state /private/ax-local/gateway --gateway-kubeconfig /private/ax-local/kubeconfig --case sandbox-policy --evidence /path/to/new/evidence
```

The `sandbox-policy` case runs `packages/runtime/tests/extended/sandbox-policy.test.ts`. Guard tests belong in the existing extended suite; the native run must retain image/profile identity, exact commands, observed outcomes and cleanup evidence. Model turns use synthetic fixture content. Tests never push to user remotes or mutate an operator's active service.

Verification on November 30, 2026:

| Check                                                 | Observed result                                                             |
| ----------------------------------------------------- | --------------------------------------------------------------------------- |
| Focused policy/actor/Git/report/admission regressions | 13 files, 59 tests passed                                                   |
| `pnpm check`                                          | Passed; runtime and agents LSP diagnostics contain no errors or warnings    |
| `pnpm test:all`                                       | 157 files passed; 695 tests passed, 2 skipped                               |
| Contributor skill validation                          | Passed using the skill-creator validator in an isolated PyYAML environment  |
| Disposable runner tests                               | 5 passed                                                                    |
| Native sandbox-policy journey                         | Passed all four roles on the pinned OpenCode 2.3.0 image; cleanup confirmed |

Check and full-suite logs are retained at `/tmp/abra-sandbox-guards-check.log` and `/tmp/abra-sandbox-guards-test-all.log`. The initial full run had two browser failures; both passed in isolation and the subsequent full run passed. Unit tests alone are not native acceptance evidence. The policy does not claim to detect every transient source mutation, freeze ignored dependency contents or grant additional host, credential, egress or external write authority.

## Recovery

| Code                                     | Clearing action                                                                                                                          |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `ROLE_TOOL` / `PROFILE_DENIED`           | Use assigned reporting tools; preserve the explicit restriction until its owner revises it.                                              |
| `WORKER_ASSIGNMENT` / `SANDBOX_IDENTITY` | Reconcile the current actor/session/generation through Abra; do not retry an obsolete writer.                                            |
| `PATH_SCOPE` / `READ_SCOPE`              | Use assigned paths or report the concrete scope conflict. Source-edit symlink support does not relax capture rules.                      |
| `WORKER_OUTPUT_CHANGED`                  | Preserve changes, deliberately restore assigned HEAD/index/source, rerun invalidated proof, then submit a new report call.               |
| `WORKSPACE_POLICY` / `CONTEXT_POLICY`    | Select a current image/policy through explicit fresh-admission recovery. Do not silently upgrade an actor or replay an uncertain prompt. |
| Unavailable actor observation            | Reconnect the assigned actor; retained controller Git objects are insufficient for new report acceptance.                                |

Runtime procedures remain in `abra-openspec-execution`. The contributor [guard-policy skill](../../.agents/skills/guard-policy/SKILL.md) maps enforcement owners without becoming a bundled runtime prerequisite.

Repository Workspace/profile selection is captured for new executions. Retrying an existing execution preserves its captured identity; updating the repository declaration does not rebind that actor. Preserve incompatible work and ask Abra to inspect the available recovery or explicitly authorized replacement-work route rather than repeatedly retrying an old image.

## Native acceptance result

The disposable `sandbox-policy` journey passed in 44.05 seconds on November 30, 2026. Evidence is retained at `/tmp/abra-sandbox-guards-20261130-native-3`: `sandbox-policy/sandbox-guards.json` records per-role commands, native editor names, adopted local/candidate commits and report fingerprints; `worker.json` binds image digest `sha256:64bbd9e16d18deaaaf79e59dac0bf95953da1bb5255e43cccb3928e96554f34c` and template `worker-64bbd9e16d18deaaaf79e59dac0bf95953da1bb5255e43cc`. `summary.json` reports the passed case and `cleanup.json` confirms actor/cluster volume, image tag, private state, child process and forward cleanup.

Explore and Apply completed actual native edits through internal aliases. Apply's local commit and later untracked content survived controller adoption. Review and Research ran investigation/dependency/test commands, refused staged-only source contamination through real actor validation and then accepted clean reports. Native editing and management restrictions and replaced-session permission refusals remained effective in every role.

Earlier fixture attempts remain separately retained at `/tmp/abra-sandbox-guards-20261130-native-1` and `-2`. Their failures were a void shell-API return assumption and a missing fixture publication directory; both runs confirmed cleanup. The final successful run used retained native shell exit/output observations and an existing publication home.
