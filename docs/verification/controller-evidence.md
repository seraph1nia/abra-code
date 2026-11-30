# Controller evidence and report coordination

Change: `deepen-controller-evidence-and-report-coordination`.
Evidence directory: `/tmp/abra-controller-evidence-verification`.

## Ownership and compatibility

The mailbox adapter validates assignment/native prompt provenance and the answer's
current authority. Commands own replay/effect ordering. `Obligations` commits
progress, keyed questions and waits with delivery evidence under short controller
coordination; `Messages` does so for replies and `CodingChecks` for Review reports.
Progress rechecks replay after external capture, preserving its original time and
captured item on concurrent delivery or response loss. Questions expose the current
retained answer. Repeatable reads and immutable research publication retain their
existing identities. No global lock encloses actor/Git/compiler/publication work
or a report-specific lock wait.

`Reports` uses `ReportFile` for Markdown installation and bounded reads. The
research owner retains scope, base, assignment, acceptance and receipt checks.
The shared physical protocol exclusively links validated bytes, commits the owner
receipt, then retires verified staging. Existing matching bytes and earlier
content-bearing intents recover under their original identity. A stopped or stale
publication cannot grant acceptance; installed evidence remains available.
Controller recovery can finish a retained intent after the native worker completed
and its active role was cleared. This is separate from a live worker submission.

`CodingChecks.prepareApply` orders full-spec readiness and approved-content checks
for initial Apply entry, authorized phase recovery and capacity retry. Phase,
correction, capacity and native admission remain with their existing owners.
Lightweight preparation consults no OpenSpec setup. Uncertain admission and paused
continuation retain the original prompt; synchronization selects verification.

The fresh `verifiedCandidate` interpretation joins immutable Git identity with
complete successful captured checks, verifier retirement and independent Review
session/content. Archive, delivery and merge retain specification, archive-tree,
publication, approval, operation, feedback and forge gates. Historical producer
assignments are allowed. The merge guard rechecks owned records separately from
content consistency. No readiness flag, wire format or record schema was added;
unknown additive record evidence still uses the existing record codec.

## Reproduction and focused evidence

```sh
pnpm test:one packages/runtime/tests/unit/worker-reports.test.ts \
  packages/runtime/tests/unit/research-publication.test.ts \
  packages/runtime/tests/unit/report-files.test.ts \
  packages/runtime/tests/unit/apply-preparation.test.ts \
  packages/runtime/tests/unit/candidate-finishing.test.ts \
  packages/runtime/tests/unit/sandbox-history.test.ts \
  packages/runtime/tests/unit/records.test.ts \
  packages/runtime/tests/unit/native-message-admission.test.ts
```

`mailbox-baseline.log` retains the original deterministic `LOCKED: controller is
owned` failure. A stalled mailbox read prevented control and pause before the
change. `candidate-baseline.log` retains an archive accepting incomplete checks
and a missing stage-binding rejection. `apply-baseline.log` passed the existing
20 entry/recovery behaviors before extraction.

Focused tests use explicit barriers rather than elapsed-time thresholds. Coverage
includes simultaneous independently constructed controller owners, lost mailbox
acknowledgement, one capture receipt, current keyed answers, conflicting identities,
recoverable wire rejection and foreign native provenance. Research uses real
report files and reopened file-backed execution records. Physical coverage includes
concurrent destination conflicts and preservation after refused receipt commits.
Finishing uses disposable real Git refs and varies candidate, check, Review and
publication bindings independently. No fixture pushes to a user remote.

`focused-final.log` passed 8 suites / 75 tests. `focused-final-types.log` passed the
three affected suites / 34 tests after test-only type/format corrections.
`transport-locks.log` passed 3 suites / 11 tests covering kernel exclusion across
processes, mailbox lost acknowledgements and existing steering behavior.

## Native acceptance

The required full-spec and lightweight journeys use the disposable runner from
[worker history verification](worker-history.md):

```sh
pnpm sandbox:acceptance \
  --provider-profile /home/bart/.local/state/abracode/sandbox/gateway/client/provider.json \
  --case sandbox-gateway --case sandbox-issue \
  --evidence /tmp/abra-controller-native-evidence
```

The configured shared gateway address was occupied by an existing development
node. A task-owned temporary proxy used an available address on the existing
route network, the pinned gateway image, existing TLS/login storage and the
existing database. The original provider profile and shared node were preserved.
`gateway-start.log` and `native-prerequisites.log` retain the initial failure;
`run-native.py` records the isolated resolution under the evidence directory.

The focused runner passed both selected journeys on worker image
`sha256:4dae6fdcade5b448d2b70ad7cfb5bbbe1f411e4602adc4ff88904f047ca7b0f9`:

- Lightweight: passed in 192.57 seconds, including browser live edits, pause,
  original-prompt resume, controller restart, independent checks/Review and
  delivery. Candidate, check, Review and delivery all identify
  `1834957a140048520448a7adee7b6164b766e0f4`; 12 retained transcript messages
  reopened after retirement.
- Full OpenSpec: passed in 273.29 seconds, including approved planning, Apply,
  independent specification Review, archive and delivery. Candidate, checks,
  Review and delivery all identify `96b7bfabaabf596937cc92aeb309e90be6511f01`.
  Explore and Apply used distinct sessions on one writer; verifier and Review
  actors were independent. Ten retained transcript messages reopened.

The added opt-in regression
`packages/runtime/tests/extended/research-publication.test.ts` also passed in
64.88 seconds against that same pinned template and disposable cluster. It
submits a real research tool call through the actor mailbox, checks the scoped
receipt and exact Markdown bytes, confirms retirement, restarts the controller
and reopens the original receipt and file. The retained report contains 1,850
bytes with digest
`7b4e037b367757287eb901f6e5e1a4d8a1d9ade9910ab1e02b8680dcf65c551f`.
`research-publication.json` preserves its identities and fixture report text.

```sh
# With the task-owned sandbox environment and evidence directory selected:
pnpm test:one packages/runtime/tests/extended/research-publication.test.ts --maxWorkers=1
```

Evidence is under `/tmp/abra-controller-native-evidence`. Its
`verification-summary.json` verifies the three passing cases, receipt joins,
independent actors, report digest/reopen and cleanup. Per-case `resources.json`
confirms all native installations were removed. `cleanup.json` confirms the
owned cluster, actor volume, image tag, children, forwards and private state were
removed. `gateway-cleanup.json` confirms the temporary proxy was removed, the
original gateway remains stopped and the provider profile is unchanged. The
runner was intentionally scoped to the two relevant coding journeys; this does
not claim the unrelated default seven-case acceptance run.

## Final checks

- `pnpm check`: passed (`check-final.log`), including the added native research
  regression, formatting, typed lint, all package checks, root typecheck and strict
  Effect diagnostics.
- `pnpm test:all`: passed 148 suites / 650 tests with 2 existing skips, 113.34 seconds
  (`test-all.log`). Browser assets were rebuilt by this command.
- Strict OpenSpec validation and `git diff --check`: passed.

All 14 implementation tasks are complete. The change adds no stop consolidation,
actor-routing change, new engine, storage migration, credentials feature or UI
redesign.
