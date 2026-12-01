# Tasks

## 1. Establish the AX-native proof

- [x] 1.1 Preserve the raw Substrate and dual-backend comparison revisions, identify the production execution responsibilities in each, and establish reusable behavioral baseline receipts.
- [x] 1.2 Prove two stock-runner Tasks inherit one qualified memory Workspace, have independent writable source and preparation, and make authorized requests using platform-injected credentials with placeholders only in guest state and Task metadata.
- [x] 1.3 Prove platform-authenticated native control without per-worker passwords: authorized RPC succeeds, neighboring/direct access and stale assignments are refused, replacement cannot receive stale inputs, and one captured Task can lose effective access while another continues. Record rotation bounds and copied-Gateway behavior. Stop before broader deletion if this cannot qualify without a new custom service or weaker guarantees.

Optional hint: [AX Task profiles](https://github.com/google/ax/blob/v0.4.0-rc.2/docs/manifests.md#compute-profile-and-image-references) inherit the Workspace warm path only when the Task omits its profile. The existing disposable bootstrap explicitly disables the upstream credential provider; [the standard provider installation](https://github.com/agent-substrate/substrate/blob/v1.0.1/docs/guides/egress-credential-injection.md#for-cluster-admins) must be exercised before concluding injection is unavailable.

## 2. Make managed execution AX-native

- [x] 2.1 New managed work admits only qualified AX configuration; offline validation rejects direct execution and missing configuration cannot create a fallback host worker. Configuration snapshots and new resources retain their intended immutable inputs.
- [x] 2.2 Task provisioning, lifecycle, readiness and inventory use one AX-native implementation, with no direct backend selector, inherited Substrate execution adapter, or Abra-owned actor/template/egress CRUD. Retain only documented underlying platform dependencies needed for authenticated networking, qualification or exceptional read-only physical-absence observations, and account for each.
- [x] 2.3 Repository preparation uses versioned AX Workspaces in exact-source/setup order, supports independent writable Tasks, and preserves local-only candidate transfer for fresh command verification and Review. Demonstrate actual shared-profile preparation reuse without copying native sessions or secrets.
- [x] 2.4 Real model credentials remain outside guests and Task metadata through the standard platform provider. Routine Abra operation cannot read platform/publishing secrets and no per-worker credential template is created or retired by Abra.
- [x] 2.5 Assignment custody, one-prompt recovery, shared-writer role handoff, bounded inventory/capacity, exact-head checks and Review, preview revocation and complete-history retirement retain their existing positive and negative guarantees through the AX-native interface.
- [x] 2.6 Retained legacy diff/history/reports/delivery remain readable without waking infrastructure. Live legacy management preserves identities and provides the prior-version drain action instead of using a removed backend or relabeling ownership.

## 3. Qualify and compare the completed refactor

- [x] 3.1 The existing native lightweight/full workflow, repair, controlled pause/lost reply/restart, setup, command verification, four previews, archives and restore/identity-mismatch cases pass on AX-native execution. Retain sanitized reproduction and final Task/actor inventory; clean only owned disposable resources.
- [x] 3.2 Publish reproducible diffs against `49066c9` and `16eeb6b`, separating production source, tests, installation and documentation. Identify removed, retained and added responsibilities and measure shared Workspace preparation, native recovery and operating steps. State the actual benefit or negative result without attributing renamed/deleted behavior to simplification.
- [x] 3.3 Focused regressions, strict OpenSpec validation, `pnpm check` and `pnpm test:all` pass on the final implementation; document installation, qualification, prior-version drain and teardown appropriate to AX-native operation.

Plan review question: Can a simpler AX-native implementation preserve every accepted behavior and remove the same responsibilities? Keep stock AX primitives and existing Abra product gates; do not rebuild the direct platform manager behind new names.
