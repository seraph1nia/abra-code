# Tasks

## 1. Capture and retrieve local ideas

- [x] 1.1 Initialize Ideas in a fresh work database and verify the current schema reopens with its saved wording.
- [x] 1.2 Expose schema-validated save, search and get through the existing workspace database. Verify exact multiline wording, same-request concurrent/restart replay, changed-payload conflict, literal text and tag/date filters, stable pages and exact selection among duplicates.
- [x] 1.3 Connect central Supervisor tools and authenticated workspace reads to the same operations. Verify capture with zero repositories, worker exclusion and isolation between two team workspaces, including direct reference lookup.

## 2. Carry selections through the workspace

- [x] 2.1 Make Ideas reachable in desktop and phone navigation, the palette and capture commands. Exercise filtered browse, retryable read failure, local source cards and attaching a selection to an existing draft before sending.
- [x] 2.2 Verify work intake accepts only the chosen wording from an authorized local source, preserves it on retry, and lists the resulting issue under Used in work. Reopen a local issue and replay its original input.
- [x] 2.3 Verify explicit memory publication sends only the selected sentence to the chosen destination. Cover stale or foreign selections, local receipt replay and ordinary saves with memory disabled.

[Work intake](../../../packages/runtime/src/work/intake.ts) uses the graph writer to resolve a committed request. [Memory publication](../../../packages/runtime/src/memory/service.ts) fingerprints the original payload.

## 3. Retire Memos and verify the cutover

- [x] 3.1 Make development and normal startup work with Memos absent. Retire Memos transports, setup, Compose service and notebook-specific team identity checks. Verify isolation still follows the effective work database and existing external volumes remain untouched.
- [x] 3.2 Update active setup guidance, schemas, Supervisor instructions and the notebook verification journey for local Ideas. Document local source references and the requirement for a reachable workspace on phones.
- [x] 3.3 Adapt the focused thoughts, work-intake, memory and team regressions. Run the disposable native phone journey covering save, search, discuss and accept. Retain the requested evidence and finish with `pnpm check` and `pnpm test:all` per [repository verification](../../../docs/verification/README.md).

Before archive, reconcile the superseded notebook and source-card requirements from the changes cited in the proposal. Apply the memory requirement against its predecessor. The resulting capability specs should describe one local Ideas collection and its explicit handoffs.
