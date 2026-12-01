# AX-native architecture comparison

Historical comparison of the experimental migration at `968868e`. Current setup and compatibility are described in [AX execution](../verification/ax-native-execution.md).

The AX-native refactor makes AX the sole execution layer. It removes the direct
Substrate backend, inheritance, backend selector, per-worker private-template
management and application-owned egress CRUD. Substrate remains underneath AX.
It is not a smaller runtime than the raw implementation: the current authored
production diff is **+501 lines against raw Substrate** and **−461 lines against
the dual backend**. All 14 native cases now have passing receipts across the retained qualification runs.

This distinguishes two claims. AX now owns more execution responsibilities and
its shared Workspace path is exercised. A claim that AX makes the entire raw
codebase smaller or the installation simpler is not supported by this comparison.

## Preserved baselines and reproducible Git diff

- Raw Substrate: `49066c93e6dca4081045ffd8834b8534de62acdb`.
- Dual-backend adapter: `16eeb6bb26328327492363d936b168070bc922c4`.
- Refactor branch: `ax-native-refactor`; changes remain uncommitted for review.

[Diff metrics](../verification/evidence/ax-native/diff-metrics.json) records an
actual Git tree captured using a temporary index, including new files. It does
not change the user's index or create a commit. Its metrics JSON is excluded from
the measured tree to avoid counting its own output. The working tree includes the
final report and verification receipts produced after that snapshot.

```sh
snapshot=$(jq -r .comparison_tree docs/verification/evidence/ax-native/diff-metrics.json)
git diff --stat 49066c9 "$snapshot"
git diff 49066c9 "$snapshot" -- packages/runtime/src/sandbox
git diff 16eeb6b "$snapshot" -- packages/runtime/src/sandbox
git diff 49066c9 -- packages/runtime/src packages/agents/src packages/contracts/src scripts/sandbox
```

The first three commands inspect the measured snapshot, including its generated
protocol descriptor. The last inspects current tracked changes; use the recorded
tree to include new files before they are committed.

| Changed area                        |              Net lines vs raw |              Net lines vs dual |
| ----------------------------------- | ----------------------------: | -----------------------------: |
| Authored production source          |                          +501 |                           −461 |
| Tests and fixture helpers           |                        +2,358 |                           +237 |
| Installation and probes             |                           −96 |                           −471 |
| Generated protocol/schema           | +61 and one binary descriptor | −137 and one binary descriptor |
| Dependency manifests/lockfile       |                           +33 |                            +33 |
| Documentation and retained evidence |                        +4,040 |                         +1,670 |
| OpenSpec planning                   |                          +157 |                           +151 |
| Example configuration               |                           +12 |                             −2 |

These are Git additions minus deletions across the complete diff, with renames
disabled. The raw comparison includes the preceding adapter work still present in
this branch. Documentation, tests, generated data and removed manual probes are
separate from production source. Removing obsolete test scripts is not counted as
a reduction in resource-management responsibilities. The standard protobuf
FileDescriptorSet is 51,771 bytes of generated protocol data, not authored code.

The bounded `packages/runtime/src/sandbox/*.ts` inventory is 32 files / 4,640 lines
for raw, 34 / 5,536 for dual, and 35 / 5,007 for AX-native. The refactor adds 367
lines there against raw and removes 529 against dual. This is a directory measure,
not a whole-repository complexity score.

## Responsibility comparison

| Responsibility                             | Raw Substrate                                    | Dual backend                                      | AX-native result                                               |
| ------------------------------------------ | ------------------------------------------------ | ------------------------------------------------- | -------------------------------------------------------------- |
| Resource creation/lifecycle                | Abra actor manager                               | Direct manager or AX adapter                      | AX Task API only                                               |
| Worker credential templates                | Abra creates/deletes each private template       | Same on both paths                                | Removed; one administrator-published shared memory profile     |
| Role/model launch configuration            | Private template environment                     | Private template referenced by Task               | Non-secret Task environment                                    |
| Model key distribution                     | Guest configuration                              | Guest configuration                               | Standard provider injects real keys outside guest              |
| Per-worker egress CRUD                     | Abra                                             | Abra direct / AX Gateway                          | AX Gateway binding                                             |
| Shared preparation                         | Base template/golden setup plus Abra preparation | Private Task profile bypasses Workspace warm path | Task inherits the prepared Workspace snapshot                  |
| Exact source and repository setup          | Abra bundle RPC and source-ordered commands      | Abra                                              | Retained for local-only source and candidate commits           |
| Sessions, prompt and assignment custody    | Abra/OpenCode                                    | Abra/OpenCode                                     | Retained product contract                                      |
| Check, Review, evidence and delivery gates | Abra                                             | Abra                                              | Retained product contract                                      |
| Inventory                                  | Actor list plus worker pods                      | Backend-specific                                  | AX ListTasks plus worker pods                                  |
| Partial-operation absence                  | Native observation                               | AX and native observations                        | Exceptional read-only actor absence check                      |
| Native OpenCode and previews               | mTLS Substrate CONNECT                           | Same plus AX connection                           | Same underlying transport plus AX gRPC connection              |
| Installation and backup                    | Substrate                                        | Substrate + AX/PostgreSQL                         | Substrate + AX/PostgreSQL and standard credential provider     |
| Legacy live owners                         | Direct management                                | Both implementations available                    | Explicit prior-version drain; retained evidence stays readable |

Credential injection is a Substrate platform feature exposed by AX's Gateway;
it is not an AX-exclusive capability. The benefit here is the tested standard
path and removal of Abra's guest-key/template machinery. Likewise, reusable
snapshots already exist in Substrate. AX now owns their Workspace preparation and
Task inheritance; this does not demonstrate that direct Substrate could never
provide the same behavior.

The remaining native helper has no actor, template or egress mutation authority.
Routine Substrate permissions are `viewer`; administrator publishing is separate.
It observes physical absence when a missing Task row could hide an orphan after a
failed create/delete or partial restore. Removing that observation would weaken
custody. AX's name-addressed lifecycle API still requires the isolated installation
with one trusted controller. No custom source, credential or execution service was
introduced.

## Qualification and measured costs

[The initial native proof](../verification/evidence/ax-native/qualification.json)
passed with three Tasks inheriting one Workspace, independent writes, HTTPS model
injection, no real guest/Task credentials, denied verifier egress, denied neighbor
and cleartext native access, continued access for another Task after withdrawal,
and same-name Task replacement refusing stale input. Secret refresh took
**10,180 ms**, consistent with the provider's cache. Gateway edits do not withdraw
copied live grants; effective withdrawal used confirmed Task suspension.
[Cleanup](../verification/evidence/ax-native/qualification-cleanup.json) confirmed
no owned cluster, volume, tags, forwards, children or private state remained.

[The completed operations proof](../verification/evidence/ax-native/operations.json)
observed two Tasks with the **same preparation timestamp from the shared snapshot**,
independent source and writes, denied routine Secret reads and no model admissions.
Provision/resume samples were 841/330 ms and 315/322 ms. These are warm smoke
measurements, not a cold-start benchmark or a matched performance comparison with
raw Substrate. Metadata restore preserved the original Task and snapshot; a
modified restored Task UID was refused before mutation. The restore/mismatch
exercise took 42,385 ms and ended with empty Task inventory. Bounded read recovery
covers standard connection-reset/cancellation statuses; lifecycle mutations are
never replayed automatically.

[The lightweight workflow](../verification/evidence/ax-native/lightweight-workflow.json)
completed its real model-driven source change, pause/restart, fresh checks and
Review, approval, delivery and archive. Controlled lost-prompt continuity, policy,
transport, complete history, verifier custody, research, previews, setup and repair
passed in the [recorded earlier runs](../verification/evidence/ax-native/qualification-history.json).
[The full OpenSpec workflow](../verification/evidence/ax-native/full-workflow.json)
also passed, including rejection/adoption/revision, one shared Explore/Apply Task,
fresh checks and Review, delivery, full archives and retirement. The first run
completed the product flow but a browser-history assertion selected an earlier
unsuccessful snapshot attempt; a focused regression fixed that selector while
preserving the requirement for an actual successful observation. The final full
journey passed in 595.73 seconds.

[Native parity](../verification/evidence/ax-native/native-parity.json) records all
14 passing cases. [Final isolation qualification](../verification/evidence/ax-native/qualification-final.json)
measured 9,519 ms for credential refresh. [Final inventory](../verification/evidence/ax-native/final-inventory.json)
contains no Tasks or actors; [cleanup](../verification/evidence/ax-native/final-cleanup.json)
confirms the disposable cluster, volume, tags, children, forwards and private state
were removed. The user's pre-existing project containers remain running.

[Installation measurements](../verification/evidence/ax-native/installation-measurements.json)
record 41 named setup steps before the first case: 37 foreground commands and four
background forwards. Foreground work took 296.21 seconds, including 197.81 seconds
for platform bootstrap and 44.93 seconds for `ax install`. This includes building
pinned test images and instrumenting receipts; it is not a count of manual operator
actions or a matched raw installation benchmark.

[Repository checks](../verification/evidence/ax-native/repository-checks.json)
passed: `pnpm check` and `pnpm test:all --maxWorkers=2 --maxConcurrency=1 --retry=1`, with
160 suites, 728 passing tests and two existing skips. The final command permits one
retry for existing load-sensitive browser/service cases; isolated reruns of the
earlier timeout cases also passed. No native workflow assertion was omitted.

The reusable preparation demonstrated here is platform/tool preparation. Exact
repository setup remains after Git source import. There is no claim of shared
repository dependency-install caches, elimination of the bundle RPC, or moving
unpublished candidate commits onto a public remote.

Operator costs increase over raw Substrate: pin/build/install AX CLI, server and
runner, retain AX's PostgreSQL metadata with underlying platform snapshots, publish
a qualified shared memory Workspace, configure the standard provider and HTTPS
origin trust, and enroll a scoped routine controller. An operator must version and
qualify Workspace changes. AX-native no longer requires routine per-worker secret
template creation/deletion or a choice between two backends. Direct-backend rollback
inside the current binary is intentionally replaced by draining old owners with
the preserved prior revision before using AX-native configuration.

[Current installation and recovery instructions](../verification/ax-native-execution.md)
cover qualification, missing configuration, captured versions, rotation, restore,
legacy drain and teardown. [Historical integration evidence](../verification/ax-coding-execution.md)
records raw and dual baseline parity: all original raw cases, 12 direct / 13 AX
adapter cases, and 159 repository suites / 723 passing tests with two existing skips.
Those receipts are baselines, not fresh AX-native results.

The measured architectural benefit is reduced Abra ownership of platform resource
and credential management, with shared preparation now used correctly. The measured
tradeoff is additional authored runtime code and an additional control plane and
database relative to raw Substrate. Whether that tradeoff is preferable depends on
how much value the project assigns to delegating those responsibilities to AX.
