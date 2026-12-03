# Implementation verification

## Starting state

Source revision: `8058501` (`save`). The working tree initially contained only this new planning change. No commits or remote pushes were made by this implementation.

Baseline `pnpm check` passed. Baseline `pnpm test:all` reported 804 passed, 3 skipped and one browser response timeout in `coherence/previews.ts:98`. That unchanged scenario passed its isolated retry before application source edits.

## Retained implementation

See [decisions](decisions.md) for all mechanism evaluations and [tasks](tasks.md) for individual checkpoints. All 36 exploration findings have a retained, simplified, already-satisfied or declined mechanism disposition. The remaining live AX acceptance prerequisite is separate from those implementation decisions.

The final review added a post-RPC budget check and checks before subsequent native observations, so a transport that ignores cancellation cannot advance detached work after returning late. It also retains unexpected AX invocation defects across the Promise boundary and restores their original defect identity through `sandboxIO`. All 31 focused AX/resource scenarios passed after those final source changes.

## Integrated checks

- First retained integration: `pnpm check` passed with zero Effect diagnostic errors/warnings; `pnpm test:all` passed 824 tests, with 3 skipped, across 189 passing files in 138.59 seconds.
- After the final AX review fixes: `pnpm check` passed, including generated protocol comparison, formatting, Effect lint, every package check, root typecheck and Effect diagnostics for 614 runtime files and 31 agent files.
- Final retained-source `pnpm test:all`: **825 passed, 3 skipped**, across **189 passing files**, in **140.59 seconds**. The baseline preview timeout did not recur. The added late-result regression is included in this count.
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

## Outstanding live AX acceptance

`ABRA_CODING_ENVIRONMENT` is unset, and no qualified `coding-execution.json` was found in the relevant project/private test locations. Running the actor-connection and verifier-custody extended files therefore reported **2 skipped files / 3 skipped tests**. This is missing live evidence, not passing AX acceptance.

The full acceptance runner additionally requires explicit private gateway state and an administrator kubeconfig, and transfers the current gateway writer. Existing Docker services alone do not identify an authorized disposable qualified environment. Those services were not adopted, reconfigured or stopped. A configuration path was requested from the user; task 14.3 stays open until the qualified disposable journey can actually run.

All retained code is reviewable. The change is not archived, and the unexecuted live acceptance is not represented as a successful task.
