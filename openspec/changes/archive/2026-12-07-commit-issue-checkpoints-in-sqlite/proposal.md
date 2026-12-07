# Commit issue checkpoints and work status together

## Outcome

After a crash, an issue and its controller execution agree on who owns the issue and whether it is blocked, resumed or closed. The controller no longer repairs a partially applied local status change on startup.

## Scope and choices

- Move issue execution checkpoints into the existing workspace SQLite database. The plugin retains ownership of lifecycle decisions. Keep native sessions, messages, forms and worktree inventory with OpenCode. Setup records without an issue and unrelated native plugin records retain their existing owners. [Current storage split](../../../../docs/architecture.md) · [Status reflection](../../../../packages/runtime/src/workflow/operations.ts)
- Establish which local writes form one logical transition for claim, block, resume and closure. Commit each transition's issue mutation, execution checkpoint and corresponding graph history atomically. Use revision, generation and operation ownership for concurrent changes. A retained preclaim reservation may consume capacity and must be recognizable as unclaimed. Successful claim and entry into provisioning commit together. A transaction ends before Git, native, AX or network I/O. Preserve durable intent and postcondition reconciliation for external effects. [Work transactions](../../../../packages/runtime/src/work/transaction.ts) · [Execution commits](../../../../packages/runtime/src/storage/store.ts)
- Target a fresh installation. There is no import, migration, dual write or fallback to native execution records. Selecting fresh local state is explicit. Use an explicitly fresh, disjoint installation home, database and native/AX custody. If an old controller is live on the selected resources or ownership cannot be established, refuse before starting monitors, writing or contacting providers. Never erase data or adopt old external resources. Reuse the [current-format cutover](../2026-12-07-remove-repository-legacy-paths/proposal.md).
- Implement independently of the TypeScript continuation change. If applied together, land the continuation behavior first and rerun its entry-point cases against SQLite.

## Acceptance

Inject interruption before and after each local commit and immediately reopen from a second process. Readers see the complete former or new transition and retries produce one logical history event. A stale completion cannot clear a concurrent stop or worker report. A lost external push acknowledgement still reconciles against the remote. Remove the issue-status reflection field, replay machinery and its tests for impossible half-commits.

## Capabilities

- [execution-coordination](specs/execution-coordination/spec.md) specifies atomic local issue lifecycle changes.
