# Make GitHub refresh, idea acceptance and Inbox decisions consistent

## Outcome

Marking a GitHub stream for refresh preserves a peer’s committed cursor, retry deadline or revocation. Work validates an idea excerpt at the point it accepts the issue. The operator Inbox and search agree on which decisions can be opened.

## Scope and choices

- Give the GitHub index one operation to mark an eligible stream using current persisted state. This fixes the stale marker write. Ordering between independent in-flight page fetches is a separate concurrency question. Preserve partition and credential cooldowns, revocation, and the atomic commit of a page and its continuation. [Refresh caller](../../../packages/runtime/src/work/github-inbox.ts) · [Scan writes](../../../packages/runtime/src/work/inbox-index.ts)
- Resolve a work request’s stored receipt and validate a first-time idea excerpt in the issue creation transaction. Share the local version and contiguous-wording check with memory publication. Each destination retains its own replay and authorization rules. [Issue writer](../../../packages/runtime/src/work/issue-repository.ts) · [Intake preflight](../../../packages/runtime/src/work/intake.ts) · [Memory receipts](../../../packages/runtime/src/memory/service.ts)
- Use one local idea reference for lookups, excerpts, drafts and receipts. Expose the collection at `/ideas` and `/api/ideas`. Open only fresh or current work databases. Match normalized request bytes directly on replay. This change supersedes the earlier Memos migration, bookmark and historical receipt requirements. [Reference contracts](../../../packages/contracts/src/visibility/thoughts.ts) · [Lookup handler](../../../packages/runtime/src/plugin/index.ts) · [Local Ideas cutover](../migrate-to-local-ideas/proposal.md)
- Let the panel consume the existing operator Inbox projection and use the shared form destination. Keep stale forms available as context. Reject approval receipts whose recorded intent contradicts their settlement. Reuse the workspace pagination controls for Ideas, retaining cursor navigation for search and offsets for linked work. [Inbox projection](../../../packages/contracts/src/visibility/attention.ts) · [Form destination](../../../apps/web/src/navigation.ts) · [Pager](../../../apps/web/src/pagination-bar.tsx)

## Acceptance

Interleave a refresh marker and a page commit on two database connections and recover the peer’s cursor after reopening. Reject an invented excerpt even through direct graph creation. Replay the original issue after source loss. A stale Inbox link can lead to the remaining standalone form. A filtered Ideas page survives opening an idea and returning. Work, Ideas and GitHub retain their own storage operations.

## Capabilities

- [github-work-inbox](specs/github-work-inbox/spec.md) extends the [pending GitHub inventory specification](../add-github-work-inbox/specs/github-work-inbox/spec.md).
- [workspace-ideas](specs/workspace-ideas/spec.md) extends the [pending local Ideas specification](../migrate-to-local-ideas/specs/workspace-ideas/spec.md).
- [work-visibility](specs/work-visibility/spec.md) extends the workspace behavior defined for [operator decisions](../simplify-operator-workspace/specs/work-visibility/spec.md) and [Ideas navigation](../migrate-to-local-ideas/specs/work-visibility/spec.md).
