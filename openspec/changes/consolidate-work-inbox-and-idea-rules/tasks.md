# Tasks

## 1. Preserve peer progress when requesting GitHub refresh

- [x] 1.1 Give the index ownership of marking an eligible existing stream for refresh. Remove the caller's whole-scan replacement. Verify that an explicit refresh still schedules an eligible warm stream within the existing work limit.
- [x] 1.2 Reproduce the stale-marker interleaving deterministically with two independent connections. After reopen, verify the peer's page and cursor, watermark and attempt time. Cover intervening failure backoff, credential and partition cooldowns, and stream removal by revocation.

The scheduler overlays cooldown records onto scan state. Copying that snapshot back into the scan risks persisting transient state as well as overwriting progress. Exercise the operation actually called by refresh. [Scheduler](../../../packages/runtime/src/work/github-inbox.ts) · [Integration tests](../../../packages/runtime/tests/integration/github-inbox.test.ts)

## 2. Accept local idea wording once at each destination

- [x] 2.1 Enforce first-time source validation in ordinary issue creation after receipt resolution, inside the existing issue transaction. Remove the standalone request-existence preflight. Prove direct graph and controller intake agree on valid, invented, stale, foreign and missing sources. Rejection leaves no issue, event, dependency or receipt.
- [x] 2.2 Verify identical concurrent or restarted requests resolve to one issue, a changed request conflicts, and previously accepted local work replays after source loss. Preserve existing GitHub assignment, project authorization and batch behavior.
- [x] 2.3 Use the same version and contiguous-excerpt rule for first memory publication. Verify only the selected wording is published and an accepted publication retries from its own receipt.

## 3. Use one local idea reference

- [x] 3.1 Carry local reference types through live search and detail contracts, tools, RPC, HTTP and UI consumers. Use the same reference for stored evidence, drafts and receipt replay.
- [x] 3.2 Make Used in work one validated operation. Remove the handler's full-detail pre-read and the legacy notebook branches from the live query. Verify a current local reference with zero or multiple pages of matches, rejection for a stale or foreign selection, and existing central-workspace access rules.

The original migration and GitHub inventory capabilities are pending deltas. This change supersedes the earlier notebook compatibility requirements. [Local Ideas cutover](../migrate-to-local-ideas/proposal.md) · [GitHub inventory](../add-github-work-inbox/proposal.md)

## 4. Align the operator Inbox and Ideas navigation

- [x] 4.1 Use the Inbox projection for the panel's actionable forms, permission list, work rows and count. Route current forms through the shared form destination. Exercise stale-link recovery to a standalone form, a bound task represented once, and a separate permission. Retain stale context, binding checks, and existing quiet-mode behavior.
- [x] 4.2 Reuse the shared pagination bar in the Ideas list and Used in work. Verify first and last page controls, previous-page navigation, a filtered list restored after detail, and linked work paging without losing that filter.

The [Inbox projection](../../../packages/contracts/src/visibility/attention.ts) already identifies usable forms. The [pagination bar](../../../apps/web/src/pagination-bar.tsx) accepts callbacks and labels for either paging model.

- [x] 4.3 Remove obsolete notebook configuration, collection routes, bookmark and draft readers, work database migrations and request decoding for older formats. Reject unsupported approval settlements at the contract boundary. Verify current form submission and draft recovery.

## 5. Verify the integrated change

- [x] 5.1 Run the focused persistence and attention regressions, build the web app with `pnpm web:build`, and exercise the affected Inbox and Ideas browser scenarios. Finish with `pnpm check` and `pnpm test:all` on the completed change.
