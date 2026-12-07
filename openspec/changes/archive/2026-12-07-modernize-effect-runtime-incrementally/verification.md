# Implementation verification

## Starting state

Source revision: `8058501` (`save`). The working tree initially contained only this new planning change. No commits or remote pushes were made by this implementation.

Baseline `pnpm check` passed. Baseline `pnpm test:all` reported 804 passed, 3 skipped and one browser response timeout in `coherence/previews.ts:98`. That unchanged scenario passed its isolated retry before application source edits.

## Retained implementation

See [decisions](decisions.md) for all mechanism evaluations and [tasks](tasks.md) for individual checkpoints. All 36 exploration findings have a retained, simplified, already-satisfied or declined mechanism disposition. All 95 tasks are complete, including disposable live AX acceptance.

The final review added a post-RPC budget check and checks before subsequent native observations, so a transport that ignores cancellation cannot advance detached work after returning late. It also retains unexpected AX invocation defects across the Promise boundary and restores their original defect identity through `sandboxIO`. All 31 focused AX/resource scenarios passed after those final source changes.

## Integrated checks

- First retained integration: `pnpm check` passed with zero Effect diagnostic errors/warnings; `pnpm test:all` passed 824 tests, with 3 skipped, across 189 passing files in 138.59 seconds.
- After the final AX review fixes: `pnpm check` passed, including generated protocol comparison, formatting, Effect lint, every package check, root typecheck and Effect diagnostics for 614 runtime files and 31 agent files.
- After the final AX review fixes, `pnpm test:all` passed 825 tests, with 3 skipped, across 189 passing files in 140.59 seconds. The added late-result regression is included in this count.
- After the native compatibility and test-interceptor fixes below, final `pnpm check` passed with zero Effect diagnostic errors/warnings, and final `pnpm test:all` passed **825 tests, with 3 skipped, across 189 passing files in 143.54 seconds**. The baseline preview timeout did not recur. The separately provisioned native run below executed all seven selected native tests without skips.
- `git diff --check` passed.

## Additional real boundary checks

| Check                                                           | Result                                                                                                                                                            |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Disposable real Dex browser journey                             | 1 passed, 16.29s: signed login, account switching, deep links, expiry, independent viewer HTTP/WebSocket revocation, team isolation and credential leakage checks |
| Basic Memory 1.0.0 agent-memory and team-controller integration | 8 passed, 81.61s: real stdio provider restart/disconnect cleanup, receipt identity, publication recovery and team-private access                                  |
| Portable React report/export                                    | 2 passed, 31.03s: real diagrams/compiler, exact inert payload, resource blocking, moved offline artifact, notices and feedback                                    |
| Inspector observation browser suite                             | 18 passed, 33.92s: drafts, navigation/reload, delayed/failed reads, focus/forms and narrow viewport behavior                                                      |
| Work graph and inbox parity                                     | 31 passed: real SQLite, source-link rollback, restart/revision and independent-process claim/batch exclusion                                                      |
| Workflow scope fixture reconciliation                           | 35 passed: inbox, intake, batch and lead recovery keep callbacks in the actual fixture lifetime                                                                   |
| Mailbox/verifier/application ownership                          | 19 passed: independent reply waiters, owner shutdown, real process-group cleanup and retained uncertainty                                                         |

The Basic Memory executable came from a task-owned temporary virtual environment; no repository dependency was added. Native process, HTTP, SQLite and browser fixtures used their owned temporary resources and recording/local services. No fixture pushed to a user remote.

## Disposable live AX acceptance

The initial environment had no qualified `ABRA_CODING_ENVIRONMENT`. After the user requested that this be fixed, a task-owned installation was provisioned with the existing acceptance lifecycle, worker builder, interrupted-enrollment recovery and native qualification fixture. The [enrollment recovery proof](evidence/native-ax/enrollment-recovery.json) confirms that interrupted creation recovered with the same namespace UID. A local provider fixture supplied model responses. No existing gateway writer was transferred, and no paid provider was used.

Two preliminary runs exposed and then verified fixes for a consumed native response contract and a test adapter. Stock ActorTemplate/AccessPolicy responses omit `kind`; their projection now permits its omission while the principal observation still requires ServiceAccount identity. A regression confirms the same canonical fingerprints with or without those declaration kinds. The actor replacement test interceptor now forwards the original operation arguments, preserving its budget instead of recursively entering the root wrapper. Both preliminary installations were cleaned before the successful run.

The final qualification wrapper passed **1 test in 131.22 seconds**, including the following **5 files / 6 tests in 76.64 seconds**. This is seven native tests in total; the nested duration is included in the wrapper duration.

| Existing native test                                                          | Retained evidence                                                                                                                  |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Qualification, independent writes, authenticated access and memory continuity | [Qualification ledger](evidence/native-ax/qualification-ledger.json), [native proof](evidence/native-ax/native-qualification.json) |
| Actor connection and same-name replacement (2 tests)                          | [Git binding](evidence/native-ax/actor-git-binding.json), [replacement refusal](evidence/native-ax/actor-replacement.json)         |
| Verifier custody and restart recovery                                         | [Custody proof](evidence/native-ax/verifier-custody.json)                                                                          |
| Retained native history and failed-page recovery                              | [History proof](evidence/native-ax/native-history.json)                                                                            |
| Streamed ingress and WebSocket routing                                        | [Ingress proof](evidence/native-ax/preview-ingress.json)                                                                           |
| Explicit pause/resume, preview revocation, restart and identity drift         | [Preview lifecycle proof](evidence/native-ax/native-previews.json)                                                                 |

The [result](evidence/native-ax/result.json), [qualification log](evidence/native-ax/native-qualification.log) and [follow-up log](evidence/native-ax/native-followups.log) record the passing run. The [temporary wrapper source](evidence/native-ax/acceptance-source.txt), [orchestration source](evidence/native-ax/orchestration-source.txt), [private namespace launcher](evidence/native-ax/namespace-launch-source.txt) and [source manifest](evidence/native-ax/source-manifest.json) retain the exact exercised code; no permanent harness was added. The wrapper was removed before final integrated checks. Provider response internals were omitted from the retained native proof.

[Cleanup](evidence/native-ax/cleanup.json) confirms the disposable cluster, owned children and private state were removed, with existing gateway state preserved and no cleanup errors. The pre-existing Dex, registry, AX control-plane and memory containers remained running. The [secret scan](evidence/native-ax/secret-scan.json) checked 71 text files with zero findings. No fixture pushed to a user Git remote.

No required acceptance remains outstanding. The change is left unarchived because archiving was not requested.
