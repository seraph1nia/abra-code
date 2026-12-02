# Durable worker history and native acceptance

This builds on the completed sandbox ownership cleanup. The prior evidence in
[sandbox contract cleanup](sandbox-contract-cleanup.md) describes the earlier
latest-eight-message retention behavior; the archive below replaces that limit.

## History and retirement ownership

`SandboxHistory` owns private native-message pages and a versioned manifest in
controller native storage. Each page contains at most eight canonical OpenCode
messages, including full text, tool content and native metadata. SDK schema
encoding preserves native timestamps. Page hashes validate stored bytes after
JSON normalization. External files referenced by a message are not copied into
this archive. Browser history still uses the existing visible-message projection,
eight-message/512-KiB response bounds and explicit content-limit markers. Hidden
reasoning and provider replay data do not enter that projection.

The report observer checkpoints up to four pages per refresh. A changed newest
page starts a fresh scan; unchanged pages reuse their content hashes. Each page
is stored before its progress pointer, so an interrupted write can be retried.
No transaction across native reads is assumed. Provisional captures never grant
retirement permission. Content-addressed pages from superseded observations remain
in controller storage; this change adds no pruning policy.

Stop rejects new assignment calls, revokes previews, closes observers and drains
calls. Pause captures provisional history and suspends the VM without interrupting
native work or cancelling its inbox. Resume continues the original prompt. Terminal
stop history capture cancels the session's pending inbox, interrupts and
waits when needed, confirms no active execution or pending work, follows native
cursors to the terminal page, validates every retained page and checks the newest
page again. Only then can it record a final completeness receipt. A missing native
session requires an explicit `session.get` not-found response from the exact actor
and a matching preparation intent whose `native_started` flag is absent. The
controller records that flag before attempting native admission. Missing admitted
or legacy sessions and network errors cannot establish safe empty history. Every record binds execution, generation,
actor UID/template/environment, session and prompt identity.

Capture failure is logged and leaves progress for retry; suspension still runs.
Retirement checks every session belonging to each actor it would remove, including
an earlier session already marked retired by a partial/legacy cleanup. Missing
archives trigger an explicit cleanup recovery: resume that stopped actor, finish
capture and suspend it again, including on failure. All required session receipts
are validated before any actor is deleted. Resume invalidates its prior receipt
before asking Substrate to continue. Read-only history never resumes an actor.
Legacy excerpts remain readable but cannot authorize deletion. The UI distinguishes
complete archives, incomplete captures and legacy excerpts of unknown completeness.

These guarantees cover Abra-owned admissions and lifecycle operations. Concurrent
external native administration is not excluded atomically; the existing Substrate
name/UID routing limitation remains as documented in [API evidence](../supported-apis.md).
Already deleted legacy actors cannot be reconstructed from excerpts.

## One-command native acceptance

Use Linux with pidfds, rootful Docker, stock AX v0.4.0-rc.2 and its bundled
Substrate v1.0.0, kubectl, Git, OpenSSL, Python 3, frozen pnpm dependencies and
Chromium. See [current installation and gateway recovery](ax-native-execution.md).
The selected native subscription gateway is quiesced during acceptance. Its latest
OAuth/key state is transferred privately to the owned disposable installation and
returned before teardown; no concurrent token writer or automatic paid fallback
is allowed. Failed transfer preserves recovery state and leaves the source stopped.

```sh
pnpm sandbox:acceptance --gateway-state /private/gateway --gateway-kubeconfig /private/kubeconfig --check
pnpm sandbox:acceptance --gateway-state /private/gateway --gateway-kubeconfig /private/kubeconfig --evidence /tmp/NEW-native-proof
```

`--evidence` names a new retained directory. `--ax` selects the qualified stock
executable. Repeat `--case` for a focused run; its summary names the selected
cases and does not claim full acceptance. The runner builds the checkout's worker
image, uses native `ax local` start/delete and explicit enrollment/qualification,
first verifies direct credential injection with LiteLLM absent, then runs the
configured subscription service and serial native journeys:

- Actor Git/location binding and same-name replacement.
- Preview ingress, streaming and WebSocket behavior.
- Four concurrent previews and lifecycle behavior.
- Native full-message capture, failed-page recovery, durable reopen and retirement.
- Active verifier interruption, injected lost retirement acknowledgement and durable cleanup recovery.
- Research semantic refusal followed by a corrected native tool call, browser guidance, native PNG read and retained screenshot.
- Setup, lightweight pause/resume/restart/delivery and full OpenSpec journeys. The full OpenSpec fixture also requires Explore and Apply to retain their own browser screenshots without adding them to delivered source.

Foreground steps retain `command.json`, `run.log` and `result.json` under `steps/`.
Forward steps retain their command and log; `cleanup.json` confirms their shutdown.
Per-case directories contain existing product receipts, screenshots and snapshots.
`worker.json` identifies the image digest/template; `run.json` identifies owned
resources; `summary.json` records results and `cleanup.json` records cleanup proof.
A failed case stops later cases and returns nonzero. SIGINT and SIGTERM run the
same cleanup. A prerequisite failure allocates no infrastructure.

Cleanup uses pidfds and an inherited run marker to terminate only this run's
children, including detached/reparented native processes. It deletes only its
cluster, actor volume and image tag, verifies forwards are closed and removes
private state. Evidence stays outside that state. Cleanup failure returns nonzero
and preserves the private root for recovery; inspect `run.json` and failed cleanup
step logs before removing those exact resources. SIGKILL or host loss cannot run
handlers: use those same ownership records for manual recovery. Evidence and any
unrecovered private state must stay private.

## Verification results

Focused baseline: assignment connections and transcript projection passed (7 tests).
Focused archive/connection/runner regressions cover recovery, full tool payloads,
corrupt/foreign/provisional receipts, legacy excerpts, native mutation during scan,
shared-actor deletion, resume invalidation, owned-process cleanup and termination.
Final command-backed results on 2026-11-30:

- `pnpm check`: passed, including typed lint, workspace checks and strict Effect diagnostics. Log: `/tmp/abra-history-handoff-check.log`.
- `pnpm test:all`: 144 suites passed, 607 tests passed and two existing skips (609 total), 100.66 seconds. Log: `/tmp/abra-history-handoff-all.log`.
- Focused archive/connection/RPC/runner checks: 18 tests passed. Log: `/tmp/abra-history-final-focused.log`.
- Strict OpenSpec validation and `git diff --check`: passed.

All seven native cases have passing evidence, composed across runs rather than a
single successful default run. Actor binding/replacement, four previews and setup
passed under `/tmp/abra-history-native-evidence-7`; native history and ingress passed
under `/tmp/abra-history-native-evidence-8`. The focused product run at
`/tmp/abra-history-native-evidence-10` passed both lightweight and full OpenSpec
journeys. Its `verification-summary.json` references the exact passing case results
and validates resource cleanup, matching candidate/check/Review/delivery heads,
distinct writer/verifier/Review identities and shared-writer Explore/Apply bindings.

The native history fixture preserved 20 messages, including 78,000-byte tool
results, across an injected second-page failure, file-store reopen and physical
actor deletion. Four native pages included an empty terminal page. Product history
reads returned 14 and 10 visible messages after retirement through native RPC.
The lightweight journey retained one original prompt across pause/resume/restart;
the full journey used distinct Explore/Apply sessions on one writer and independent
verification/Review actors before delivery, archive and retirement.

Acceptance caught and fixed two implementation regressions: final sealing during
pause interrupted native work, and decoded transcript optionals contained explicit
`undefined` fields that the native JSON RPC encoder refused. Pause retention is now
provisional; the web gateway normalizes its history response. Focused tests also
prove that an evidence-store failure after ownership validation cannot prevent
suspension, while missing history still prevents deletion.

Default acceptance runs exposed an intermittent preview transport HTTP 503 while
opening the app iframe. Identity preflight diagnostics reported no failure in the
latest occurrence. The preview case also passed in the retained run above; its
intermittency is unresolved. Failure evidence is retained under
`/tmp/abra-history-native-evidence-8/sandbox-previews`. The command reports such
failures and stops later cases; it does not retry or convert them into a pass.
Use `--case` for a focused investigation. The default full-run result is not claimed
as passing in the aggregate evidence.

Every allocated run's cleanup receipt confirms its cluster, actor volume, image
tag, owned children, forwards and private state were removed. The existing model
gateway could not start because its static IP was occupied by the existing k3d
node. Verification therefore used a task-owned temporary proxy container with the
existing provider profile/database. That container was also removed; the original
gateway remains stopped, and shared cluster configuration was not changed.
`gateway-cleanup.json` records this restoration. Future acceptance requires a
running gateway as stated in the prerequisites above.
