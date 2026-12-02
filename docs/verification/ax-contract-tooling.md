# AX contract and tooling verification

## Starting-state baseline

On 2026-12-02, commit `f9cb9d5`, isolated fixtures reproduced these failures:

- Enrollment interrupted immediately after Kubernetes creation could not retry:
  `Application resource identity/definition conflict: Namespace//abra-client`.
- Gateway preparation accepted both replacement of the login PVC with `emptyDir`
  and replacement of its credential `envFrom.secretRef`.
- Provisioning the same operation first as a writer and then as command work
  returned the same actor, with one creation and the writer Gateway/providers
  still attached.
- Enrollment accepted `https://provider.test:8443/v1`; the runtime
  `publicAxProviders` contract rejects that port.

These observations used the existing enrollment/gateway fakes, temporary private
state and a mocked AX API. They made no installation changes. The preceding
review of this same commit passed `pnpm check`, `pnpm test:all` (164 files,
733 tests, two skipped), and Python sandbox discovery (11 tests). Native journeys
have not yet been rerun for this change.

## Stable acceptance process cleanup

The TypeScript acceptance-only adapter passed five routinely discovered integration
tests on Node 26.13.0. Real Linux pidfds demonstrated TERM, KILL escalation,
reparented-child cleanup, an exited handle remaining exited and an untouched
unrelated sentinel. Failure tests cover missing native libraries/symbols, ownership
inspection failure and interrupted polling; descriptor accounting checks release.
No production runtime imports this adapter.

Whole-host ownership inspection also encounters ordinary nondumpable desktop and
session processes. The acceptance entrypoint now creates a private Linux
user/PID/mount namespace and `/proc`, retaining the caller's UID/GID. Its pidfd
preflight and marker inspection see only the run's descendants. Desktop apps need
not be closed. Browser daemon sockets and temporary state are private as well.
The read-only native prerequisite check passed through this entrypoint on
2026-12-02; evidence is `/tmp/abra-acceptance-evidence-DJhrz4`. This does not
establish passing native journeys.

## Routine verification

The final serial suite passed on 2026-12-02: **177 files, 784 tests passed, two skipped**
(108.49 seconds). Earlier full runs also passed. An overlapping native/routine
run hit the existing five-second diagram-publication timeout; its isolated
recheck and the final serial suite passed. The suite discovers the TypeScript enrollment,
credential, gateway, worker, generation, runner and pidfd regressions normally;
these tests need no personal model credentials or live AX installation. Extended
native journeys remain explicitly selected.

- `pnpm check`: passed, including offline generation, formatting, typed lint,
  workspace checks and strict Effect diagnostics. `/tmp/abra-ax-final-check.log`.
- `pnpm test:all`: final serial run passed. `/tmp/abra-ax-final-all.log`.
  `/tmp/abra-ax-diagram-recheck.log` retains its passing focused recheck.
- `pnpm exec vp pack`: passed. `/tmp/abra-ax-plugin-build.log`.
- Strict OpenSpec validation: passed. `/tmp/abra-ax-openspec.log`.
- License evidence: 1,421 components and 44 distributed source files passed.
  `/tmp/abra-ax-licenses-check.log`. Pinned Buf/Protobuf-ES/TypeScript notices and
  the seven generated protocol files are recorded. Four already-stale bundled
  instruction hashes were refreshed after inspecting their existing adaptations;
  the instruction files themselves were unchanged.
- Real browser in the private namespace: open, snapshot, close, pidfd ownership
  inspection and empty owned-process inventory passed.
  `/tmp/abra-ax-browser-scope.log`.

## Native run dispositions

`/tmp/abra-ax-contract-native-final-20261202-1` stopped before the first enrolled
resource or gateway transfer. The acceptance-only kubectl interruption proxy
buffered the forwarding readiness output that AX consumes. Its replacement uses
Node `execve` for ordinary commands so streams remain direct; a real read-only AX
Workspace listing through the corrected proxy passed. The failed run's retained
cleanup confirms its cluster, owned processes, private state and image tags were
removed. No product journey is credited to that run.

The second source-bound run is retained under
`/tmp/abra-ax-contract-native-final-20261202-2`. Real interrupted enrollment
recovered the original UID/operation; direct and subscription qualification,
strict TLS/streaming/tool probes, lifecycle recovery, operations, continuity,
policy, connection, history, verifier custody, Research, setup, gateway and repair
passed. Two preview tests retained string enum assertions against the new generated
numeric enum values and failed at those assertions. Full engineering reached the
plan form but exceeded Linux's Unix-socket path limit with a long browser session
name beneath the initial private-root prefix. Those assertions now use `TaskState`
and the runner uses a short private-root prefix. A real seven-digit-PID approval
session opened, produced a snapshot and closed with complete owned cleanup:
`/tmp/abra-ax-long-session-browser.log`.

Run two completed recreation with a different installation UID, refused old
custody without successor allocation, established fresh enrollment/qualification,
and returned the latest gateway state to the original installation. Its
`gateway-transfer.json` confirms unchanged credential/TLS identity and preserved
original backups; `cleanup.json` confirms cluster/image-tag/process/private-state
cleanup. The unrelated sentinel remained unchanged before deliberate fixture
cluster deletion. The run honestly reports **11 passing and three failing cases**;
its failures remain failures.

## Final native coverage

[The audited coverage record](evidence/ax-contract-tooling/final-native.json) links
passing evidence for **all 14 scenarios**. This is composed coverage, not a claim
that one default run passed every case:

- Run three passed 12 scenarios, including both corrected previews. Gateway
  exceeded its overall Review wait; full engineering encountered a native
  `ClientError` during editorial replanning. Both failures remain recorded.
- Run four passed full engineering (548.86 seconds), including the actual plan
  rejection/adoption/revision browser flow, implementation, checks and independent
  Review. It again exceeded the gateway's overall four-minute wait.
- The gateway wait now matches repair's existing bounded eight-minute window.
  No acceptance assertion changed; full-spec and repair windows stayed unchanged.
  Run five passed gateway in **361.14 seconds**, beyond the old window, then passed
  inventory, recreation, old-custody refusal, fresh enrollment/qualification,
  gateway return, secret scans and complete cleanup.

The audit compares source manifests from runs three through five. Runtime and
other execution source hashes agree. It verifies the exact native-only test wait
change. Eleven absent paths are normalized explicitly: repository autosave
committed already-deleted Python/bridge files during run three, changing Git's
inventory without changing working-file bytes. That run's conservative source
guard failure remains in its original summary. No source changes are concealed.

Final evidence is retained privately at
`/tmp/abra-ax-contract-native-final-20261202-{3,4,5}`. The final focused run's
summary passes, and its cleanup confirms no owned cluster/process/private-state
remains. Its gateway-transfer record confirms latest state returned with the same
credential/TLS identity and unchanged original backups. Earlier `ClientError` and
timeout observations are preserved; passing reruns do not erase them or establish
that every native invocation will succeed.
