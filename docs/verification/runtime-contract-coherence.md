# Runtime contract coherence

Change: [restore-runtime-contract-coherence](../../openspec/changes/restore-runtime-contract-coherence/proposal.md).
Audit baseline: `2064521`. The audit's routine acceptance was green (655 tests,
two skipped), despite six reproduced failures. The implementation adds regressions
at the command, native adapter, durable mailbox, Git and actor registration boundaries.

## Ownership after the change

| Concern                        | Before                                                                    | Current owner and callers                                                                                                                                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Current waits                  | Execution, attention and presentation separately selected statuses        | Contracts `activeWaits` selects generation and unresolved statuses; obligations, projections and presentation consume it. History stays on the execution.                                                                            |
| Verifier lifetime              | A linear verifier function cleaned up after ordinary results              | `VerifierCustody` journals intent, exact identity and cleanup; `verifyRemote` accepts results only through owned commits. Recovery and admission reconcile custody before replacement. Writer lifecycle/history remain separate.     |
| Semantic refusal               | Report transport enumerated error codes                                   | Command origins explicitly return `WorkerReportRefusal`. Dispatch validates provenance before work and assignment again before answering. The actor adapter exposes a native tool error.                                             |
| Report/Review/obligation calls | Concrete-class-derived ports; Review traversed Controller and Advancement | Explicit `ResearchCommands`, `ReportCommands`, `ReviewCommands`, `ObligationCommands` and worker provenance ports. Native tools select the owner; report transport receives only these ports. Advancement no longer forwards Review. |
| Actor skills                   | A second handwritten inventory omitted portable guidance                  | Actor registration consumes `skillNames(false)`. Existing role/capability admission still owns required skills and tool permissions.                                                                                                 |
| Screenshot layout              | Prompt and capture independently chose an in-checkout path                | Assignment `browser_layout` plus `workerBrowserDirectory` select the session directory. Prompt, native create/refresh read grants and actor capture consume the same interpretation.                                                 |
| Branch protection              | Decoder consumed fields absent from GraphQL                               | Readiness selects the complete policy. Both forge fixtures return only fields selected by the query.                                                                                                                                 |

The controller still owns meaningful composition: visual surface binding reads,
lifecycle commands and shutdown. Reports retain publication locks and exact scoped
acceptance/base validation. Review retains candidate, independent verification,
coverage and active-worker gates. Worker progress retains assignment/evidence
checks. These rules were not relocated into transport adapters.

## Recovery and compatibility

Verifier intent is persisted before external creation. `prepared` means creation
has not been admitted; `provisioning` may already own an external resource. Exact
actor UID/template identity is retained before resume. Interruption runs cleanup;
failed cleanup retains `error`, separately from `command_error`. Pending custody
continues consuming retained capacity and blocks replacement and finishing. Native
inventory associates its known actor UID with the execution even if the first
check/identity receipt could not be committed.

Restart reconciles an exact receipt through the existing identity-checked native
retirement protocol. An acknowledgement loss retries reconciliation of that same
resource, without replaying checks. Cleanup updates compare execution, custody
operation/generation/head/name and exact UID/template against fresh state. They
can record retirement after control supersession, preserving newer fields; command
results still require the initiating owned operation. A name now belonging to a
different UID is refused by native retirement.

If creation returned no trustworthy receipt, the controller reports
`VERIFIER_PROVISIONING_UNCERTAIN` with its original deterministic actor name. Keep
the actor, template and private controller state. Inspect the original creation
outcome using the assigned Substrate inventory and operator logs. Do not resume,
recreate or delete a same-name resource based only on its name. There is no automatic
adoption or generic ownership override; an unresolved identity remains a recovery
blocker. A conflicting receipt is likewise never activated or deleted.

New assignments select `/tmp/abracode-browser/<encoded-session-id>/`, outside Git
content. Native external-directory permission covers only that session directory
and the checkout. Session components escape permission-pattern characters. Legacy
identities requiring such escaping are refused with a preserving recovery action
instead of redirecting reads to a different historical path. `abra-browser` guidance must be loaded when browser work is
needed. The skill registration adds guidance, without installing another tool or
a new memory transport. Existing non-browser admission stays valid.

Role handoffs to retained actors preserve their original marker omission or value,
including images with the older strict assignment schema.

Retained assignments with no layout marker explicitly use
`/workspace/.abracode/browser/<encoded-session-id>/`. Their identities and captured
prompts are not rewritten. Capture reads only the selected directory, refuses
traversal/symlinks, and never searches a fallback. Legacy scratch that dirties Git
causes an explicit preserving recovery error before planning/candidate/checkpoint
transfer. The controller also rejects imported legacy scratch in candidates and
planning deltas, covering retained images that lack the actor-side guard. An operator must retain needed evidence, resolve that conflict deliberately
and retry. No automatic movement, deletion or broad ignore rule is installed.
Published evidence keeps its existing immutable receipt/read protocol.

## Verification evidence

Evidence directory: `/tmp/abra-runtime-coherence-20261130`. Baseline logs retain
failures for waits, verifier interruption, report refusal, actor skills and forge
selection. `screenshot-baseline.json` reproduces in-checkout screenshot contamination
through the unchanged Git staging/planning seam; `inventory-baseline.log` and
`browser-identity-baseline.log` retain the additional ownership and permission-pattern
regressions found during implementation. The new browser regressions exercise a disposable repository with no ignore rules,
Explore source restrictions, Apply candidates, both capture layouts and native
session read grants. See the source manifest and final check logs in that directory.

Focused coverage includes durable restart, lost answers, input rebinding, slow
validation supersession, unmarked failures/defects, verifier supersession,
provisioning uncertainty, failed identity persistence, conflicting receipts and
lost cleanup acknowledgement. Missing evidence transport bytes and retained integrity
failures remain unmarked failures, even when their code matches a semantic refusal. Existing writer pause/history, approval, capacity,
candidate consistency and publication tests remain part of routine acceptance.

Native proof is separate. The initial prerequisite check found the existing local
model gateway stopped. With explicit operator authorization, its conflicting Docker
network attachment was moved from the gateway's reserved `172.29.241.2` to
`172.29.241.3`, then the existing gateway was started. Existing credentials were reused; model selection
and gateway address stayed intact. No operator AbraCode service was restarted and
no provider was substituted. Native runs retain their own source/image/template,
scenario and cleanup evidence; incomplete runs do not establish task 8.2.

The final native run is `/tmp/abra-coherence-native5-20261130`. All six selected
cases passed: actor connection/binding, durable history, verifier custody, Research
refusal recovery, lightweight pause/resume/restart/delivery and full OpenSpec
Explore/Apply/Review/delivery. These are selected cases, not a claim that every
opt-in operational journey ran.

The worker image is
`sha256:59b43beb5235a9f2bdcc9ddbc45084b316db18ed17114a206b9ef6880de32634`,
using template `worker-59b43beb5235a9f2bdcc9ddbc45084b316db18ed17114a20`.
`image-source.json` compares all 410 production source/asset files in that image
against the final workspace and records zero mismatches. `worker.json`, per-step
commands/results, `summary.json` and `cleanup.json` retain infrastructure identities
and outcomes. Cleanup confirmed no remaining actors, cluster, actor volume, task
image tag, owned children, open forwards or private fixture state.

Research, Explore and Apply each loaded browser guidance, inspected the actual
Ready-button snapshot, read their PNG through the native tool, closed their named
browser and retained the screenshot through the controller. PNGs, snapshots and
native tool histories are retained in the corresponding case directories. The
full journey delivered clean Git content without browser scratch. Browser protocol
checks belong to the acceptance harness; independent Review assesses the parser's
approved product requirements. Neither gate was replaced by a worker assertion.

Research observed the deliberate semantic refusal and submitted a corrected
report. The verifier case observed a running command, interrupted its controller
fiber, injected a lost acknowledgement after native retirement, reopened durable
records and reconciled the original actor without accepting a check result. Writer
pause/continuation and full-message history were verified separately by the existing
native cases. Earlier failed or deliberately interrupted runs retain their cleanup
receipts; the final native result above is authoritative.

Final source starts at `2064521a3d9144761986965a8443f2690e1810b0` with 64 changed or
new package/script files described in `source.json`. Its manifest SHA-256 is
`3969fc79c0c0247ca3dd1b5f3041ad5ff35d40341b7acc96cbe681d42d1bf94f`.

| Final check                      | Result                                            |
| -------------------------------- | ------------------------------------------------- |
| `pnpm check`                     | Passed; zero lint/type/Effect diagnostic warnings |
| `pnpm test:all`                  | 153 files passed; 675 tests passed, two skipped   |
| Strict OpenSpec validation       | Passed                                            |
| Selected disposable native cases | Six passed; cleanup confirmed                     |

An earlier routine run during concurrent cluster bootstrap timed out in two
existing browser scenarios. Both named reruns and the final complete suite passed;
the failed log remains as `test-all-concurrent-failure.log`. All timeout limits and scenarios were retained.

Use the [disposable acceptance runner](worker-history.md#one-command-native-acceptance)
with the existing private gateway provider profile to reproduce native acceptance.
It builds/publishes a task-owned digest-bound image/template. Keep routine tests,
scripted adapter regressions and real native worker proof distinct when repeating
verification; skipped cases do not establish native acceptance.
