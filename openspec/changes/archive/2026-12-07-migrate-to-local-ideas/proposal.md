# Store Ideas in AbraCode

## Outcome

An operator can save a private idea in AbraCode before registering a repository, find it again after restarting, and discuss it or choose an excerpt to turn into work or explicitly publish to agent memory. A fresh work database starts with an empty Ideas collection. Phone capture requires a reachable AbraCode workspace.

## Scope and choices

- Store ideas in the workspace’s existing SQLite work database. Use shared schemas and a small TypeScript interface for save, search and get. A save commits the exact wording and its request identity together. Keep the existing central Supervisor and workspace access rules. [Work database](../../../packages/runtime/src/work/sqlite.ts) · [Current tools](../../../packages/runtime/src/opencode/tools/inbox-thoughts.ts)
- Replace Thoughts with Ideas across the workspace, including the phone view, palette, drafts and source cards. Use local references. Keep work intake and optional Basic Memory publication as separate, explicit actions. [Thoughts view](../../../apps/web/src/thoughts.tsx) · [Work intake](../../../packages/runtime/src/work/intake.ts) · [Memory publication](../../../packages/runtime/src/memory/service.ts)
- Retire the Memos client, credentials, development provisioning and Compose dependency. Validate the current configuration and local reference shape. [Configuration](../../../packages/runtime/src/config/load.ts) · [Local storage](../../../packages/runtime/src/work/ideas.ts)

SQLite fits this workload because a workspace already owns the database, a save is a short transaction, and the related issues live there. Reuse the current Effect-wrapped SQLite connection and transaction helper. Reconsider PostgreSQL if several hosts need to write the same workspace concurrently. MongoDB’s flexible documents offer little benefit for wording, tags and issue references. Effect SQL also supports SQLite. Adopting its driver is a separate work-database decision. [Transaction helper](../../../packages/runtime/src/work/transaction.ts) · [SQLite deployment guidance](https://www.sqlite.org/whentouse.html) · [Effect SQLite client](https://effect.website/docs/v4/api/sql-sqlite-node/SqliteClient)

## Acceptance

With Memos absent, save a multiline idea twice with the same request ID, restart AbraCode and find one copy. Accept one sentence for work and verify the issue retains that sentence. Reopen the workspace and verify its accepted local request replays.

## Capabilities

- New [workspace-ideas](specs/workspace-ideas/spec.md) covers local capture, lookup, explicit handoff and storage. It supersedes the external notebook behavior in the completed, unarchived [personal-thoughts change](../add-memos-thoughts-inbox/proposal.md) and supplies the local source for [memory publication](../add-self-hosted-agent-memory/specs/agent-memory/spec.md).
- Modified [work-visibility](specs/work-visibility/spec.md) covers Ideas navigation and source cards. It supersedes the Memos link and connection states in the earlier [workspace requirements](../redesign-workspace-navigation-and-search/specs/work-visibility/spec.md).
- [agent-memory](specs/agent-memory/spec.md) updates the pending capability’s first-publication rule and specifies replay of accepted local publications. Its base requirement currently lives in the [unarchived memory delta](../add-self-hosted-agent-memory/specs/agent-memory/spec.md). Reconcile those predecessor deltas before archiving this change so a later archive cannot restore a live-notebook requirement.
