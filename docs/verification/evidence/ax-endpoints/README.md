# AX endpoint verification

The [completed acceptance summary](native-acceptance.json) verifies all 14 native
cases across a full run and a targeted final-source rerun. Production source hashes
match between the runs. Workspace checks passed with 805 tests and 3 skips.

The full run passed recovery, Task operations, permissions, archive history,
verifier custody, real-model research, previews, setup, writing, review, repair and
the full OpenSpec issue workflow. Its two failed fixtures are retained under
[native-full](native-full/summary.json), including their original logs. The
continuity fixture was corrected to restore grants and origin trust and requalify
before reopening after native maintenance. Actor replacement now injects the
fault through the extracted AX operations interface.

The [targeted rerun](native-followup/summary.json) passed continuity, actor
replacement and the full issue workflow. Its [real approval cutover](approval-cutover.json)
held the original writer stopped at a real pending approval, retained a port-only
execution record, withheld endpoint publication and qualification, and confirmed
that partial state could not admit work. Explicit enrollment, fresh qualification
and controller restart preserved the original Task, actor, session, execution,
configuration and approval receipts. The same form was subsequently answered
through the browser. Apply continued on the original actor; independent review,
archive and retirement completed. No receipt was fabricated or edited to grant
admission.

Both runs used uniquely named stock AX installations and fresh source-bound worker
images. Both returned current refreshed gateway state with the same keys and
existing backups, deleted their clusters and worker tags, stopped owned children,
and removed private fixture state. Retained evidence passed secret scans.

The earlier [route validation](native-validation.json) and
[feasibility investigation](feasibility.json) retain their original scope and
limitations. They cover streamed CONNECT, native and endpoint certificate renewal,
expiration, wrong-peer/installation refusal, unauthorized host/pod/worker probes,
effective forwarding denial and zero routine child forwards. Native recovery
restores broad stock ingress, so the supported setup remains a dedicated trusted
cluster with the documented isolated maintenance window.

Reproduce through the [native acceptance procedure](../../ax-native-execution.md):

```sh
pnpm sandbox:acceptance --gateway-state /private/gateway --gateway-kubeconfig /private/kubeconfig --evidence /tmp/NEW-full-proof
pnpm sandbox:acceptance --gateway-state /private/gateway --gateway-kubeconfig /private/kubeconfig --case sandbox-continuity --case actor-connection --case sandbox-issue --evidence /tmp/NEW-followup-proof
```

Gateway transfer quiesces its single writable login state and returns current
state before cleanup. Run with the selected operator's authorization and keep
private state separate from retained evidence.
