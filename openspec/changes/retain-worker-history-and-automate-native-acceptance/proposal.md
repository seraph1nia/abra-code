# Preserve worker history before deleting actors

## Outcome

Keep complete native worker messages after actor retirement, with restartable capture and bounded chat pages. Make the disposable native acceptance recipe executable with one command.

## Scope and choices

- Add a controller-owned, identity-bound archive separate from the existing eight-message display projection. Store native messages without excerpt truncation, one bounded native page at a time; retain scan progress after each page. Periodic active observations are provisional. A final capture cancels pending session inbox work, confirms native interrupt/wait and idle state under the controller lifecycle exclusion, checks the newest page is unchanged across capture, and commits a completeness receipt only after the terminal page and persisted-page validation.
- Pause retains provisional history without interrupting native execution, so resume continues the original prompt. Terminal stops seal history; all stops still suspend when archival fails. Retirement checks every session on a shared actor before any deletion. An explicit retirement retry may temporarily resume a stopped actor to finish missing archives, then suspend it even on failure. Read-only history never wakes actors. Resume invalidates the session seal before native work can continue. Missing native sessions need explicit observed absence and retained proof that native admission was never attempted; legacy excerpts remain readable but cannot authorize retirement.
- Serve retained history through the existing bounded projection and authenticated issue/session cursor custody. Raw native content stays in private controller storage and is never replayed or exposed by a new generic endpoint.
- Add `pnpm sandbox:acceptance`: unique disposable k3d cluster, private state, pinned bootstrap/image/template, isolated forwards, serial native probes and three product journeys, retained command/result/cleanup evidence. Reuse an explicitly selected existing provider profile; never mint keys or alter shared gateway configuration. Cleanup owns only this run's cluster, volume, image tag and children, including failure/signal paths.
- Keep cloud capabilities, tenant identity, provider rotation and the external actor-name/UID race out of scope.

Raw-content preservation is verified against private archive records; browser acceptance verifies bounded visible projection. Saved final progress is reusable only while the native head remains unchanged; a resume invalidates it before work admission. These checks cover Abra-owned work, not concurrent external native administration.

Sources: [current evidence owner](../../../packages/runtime/src/sandbox/evidence.ts), [lifecycle](../../../packages/runtime/src/sandbox/lifecycle.ts), [supported native APIs](../../../docs/supported-apis.md), [bootstrap](../../../scripts/sandbox/bootstrap.sh), [prior native recipe](../../../docs/verification/sandbox-contract-cleanup.md).

## Acceptance

More than eight messages, long tool results and older pages survive stop, controller restart and deletion. Interrupted page writes resume without lost progress or duplicate display messages. A failed/missing/foreign archive blocks deletion of its actor, including when another session sharing it is complete; suspension still succeeds. Resume cannot reuse the old final receipt. Legacy excerpts remain bounded and honestly incomplete. Native acceptance produces a machine-readable summary and cleanup proof on success and failure, without touching shared resources or pushing fixture Git remotes.

## Capabilities

- Modified `safe-retirement`: [delta](specs/safe-retirement/spec.md).
- New `sandbox-history`: [delta](specs/sandbox-history/spec.md).
- New `sandbox-native-acceptance`: [delta](specs/sandbox-native-acceptance/spec.md).
