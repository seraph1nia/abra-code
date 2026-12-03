# Verification

## Starting state

- Revision: `5cf97233696724fff43a4b752b91701a0a54ee74`.
- Supplied edits preserved: modernization tasks/verification/evidence, native-observation optional kind and its unit regression, and actor-connection argument forwarding.
- Existing focused baseline: AX-budget and sandbox-credentials, 2 files / 15 tests passed.
- Separate pre-change reproduction: canceled SIGTERM-ignoring issuer rejected with `issuer_unavailable` while its PID remained live; the reproduction killed its owned child afterwards.
- Separate pre-change reproduction: nested AX call without the budget dispatched one mutation after its enclosing 25 ms operation expired and acquisition was released.

## Focused implementation checks

- Credential subprocess and manager suites: 2 files / 16 tests passed. Real SIGTERM-ignoring children and pipe-inheriting descendants are stopped before cancellation/timeout settles. The descendant fixture waits for its original leader to exit before cancellation. Competing renewal observes confirmed termination and unchanged committed metadata before it may issue.
- Private command coverage includes binary stdin/output, stdout and stderr overflow, spawn/nonzero failures, safe cleanup uncertainty and continued confirmation. Credential status exposes uncertainty while the kernel lock remains held; cancellation cannot release it.
- AX-budget suite: 12 tests passed. Both expiry and explicit cancellation prevent advancement after late acquisition/RPC completion; independent callers awaiting the same acquisition remain eligible. The supplied elapsed Clock and completed-executor lifetime are covered.
- AX lifecycle, native declaration projection and process runner regressions passed; the verifier's process-group confirmation was extracted without changing its behavior.
- Package checks initially caught a missing test-clock Scope in the new regression; its explicit test-owned Scope was added and the regression passed. Initial lock probes used the waiting lock default; they now explicitly request nonblocking acquisition and pass.

## Native acceptance on this source

A new task-owned AX v0.4.0-rc.2 installation and local provider fixture ran the retained acceptance recipe. No existing gateway writer was transferred. Qualification passed, followed by actor transport/same-name replacement, verifier custody/restart, native history, streamed ingress and preview pause/resume/restart journeys: **seven native tests passed without skips**. The qualification wrapper took 187.72 seconds, including its nested 5-file / 6-test follow-up run (97.99 seconds).

Evidence: [result](evidence/native-ax/result.json), [qualification ledger](evidence/native-ax/qualification-ledger.json), [native proof](evidence/native-ax/native-qualification.json), [wrapper log](evidence/native-ax/native-qualification.log), [follow-up log](evidence/native-ax/native-followups.log), [enrollment recovery](evidence/native-ax/enrollment-recovery.json), [source manifest](evidence/native-ax/source-manifest.json) and [cleanup](evidence/native-ax/cleanup.json). The temporary [test wrapper](evidence/native-ax/acceptance-source.txt), [orchestration](evidence/native-ax/orchestration-source.txt) and [namespace launcher](evidence/native-ax/namespace-launch-source.txt) are retained as text. Provider request/response internals were omitted. The harness's secret scan checked 71 text files with zero findings.

Cleanup confirmed the owned cluster, children and private state were removed, with existing gateway state preserved and no errors. The temporary test wrapper was removed before final static checks. Every source-manifest entry still matches the final source except this removed wrapper. The predecessor's evidence remains untouched. No fixture pushed to a user remote.

## Integrated verification

- Affected tests across AX, credential and shared process-group imports: **445 tests / 88 files passed**, 53.83 seconds.
- First routine suite, overlapping disposable native provisioning: 838 passed, 3 skipped and one 45-second timeout in the existing team-controller bootstrap scenario, across 190 files, 187.15 seconds. That unchanged scenario passed its isolated retry after native cleanup (1 passed / 3 filtered, 27.66 seconds).
- An early static-check attempt encountered the copied temporary wrapper's unused-expression warning. After the native run the wrapper was removed; copied JSON evidence was formatted before final verification.

- Final `pnpm check` passed after temporary-harness removal and evidence formatting: generated protocol comparison, formatting, Effect lint, all workspace package checks, root typecheck and Effect diagnostics (617 runtime files / 32 agent files, zero errors or warnings).

- Final `pnpm test:all` passed **839 tests with 3 skipped across 190 passing files**, 155.12 seconds, after disposable native cleanup. The earlier team-controller timeout did not recur. No production or test source was changed between the failing run and the passing isolated/full retries.
- Strict OpenSpec validation and `git diff --check` passed. All nine tracked tasks are complete; the change is left unarchived for review.
