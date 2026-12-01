# Make AX the sole managed execution layer and compare the resulting architecture

## Outcome

Build an AX-native Abra and compare it with raw Substrate commit `49066c9`, retaining dual-backend commit `16eeb6b` as a separate reference. Establish whether AX actually removes Abra-owned execution responsibilities. Functional compatibility of an added adapter is already proven; architectural simplification is not. [Prior qualification](../../../../docs/verification/ax-coding-execution.md) · [Research](../../../../docs/design/abra-v2-architecture.html#stacks)

## Scope and choices

- AX owns every managed worker Task, shared Workspace preparation, compute-profile selection, egress wiring and lifecycle. Remove the direct Substrate execution backend and backend selector, inheritance and factories. Keep OpenCode for native sessions, the host supervisor and Abra's source, role, approval, evidence and exact-head delivery gates.
- First qualify the upstream-native credential path: Gateway header injection from the standard secret provider, placeholder-only worker configuration, and authenticated platform routing for native control. If equivalent isolation cannot be proven, report that architectural constraint before adopting a custom credential service or weakening a guarantee. [AX manifests](https://github.com/google/ax/blob/v0.4.0-rc.2/docs/manifests.md#injecting-credentials) · [AX sandbox](https://github.com/google/ax/blob/v0.4.0-rc.2/docs/sandbox.md)
- Use the stock AX runner and a shared, qualified memory profile inherited from a versioned Workspace. Remove Abra's per-worker secret-template CRUD. Underlying Substrate infrastructure and documented authenticated networking plus exceptional read-only physical-absence observations remain platform dependencies, rather than a second resource manager.
- Retain the qualified isolated-installation, one-trusted-controller boundary. Before removing worker passwords, prove neighboring/direct guest access denial, current-assignment guards and stale/replacement refusal. Gateway declarations alone do not withdraw copied grants: qualify live secret refresh separately and confirm isolation of one captured Task while another continues. A failed proof is an explicit architectural finding; it must not trigger an implicit custom broker or a weakened guarantee.
- This branch targets AX-native installations. Preserve readable retained legacy evidence; refuse management of legacy live owners with an actionable drain instruction. Upgrade/migration of running installations and unrelated UI, database or supervisor rewrites are outside this comparison.

## Acceptance

1. Two Tasks inherit one Workspace profile, retain independent writable checkouts and use no real credential in Task metadata or guest configuration. Authorized model traffic works; a verifier and neighboring principal are denied. Prove native control authentication and credential rotation/withdrawal.
2. Existing full and lightweight coding, repair, controlled lost-reply pause/restart, setup, verification, previews, archive and retirement behaviors pass on AX without a selectable direct backend. Historical evidence remains readable without waking resources.
3. Produce reproducible Git diffs against both recorded commits. Separately report production source, tests, installation and documentation; identify responsibilities deleted, retained and newly added. Include shared-profile cache behavior, installation/recovery steps and native receipts. Treat simplification as a measured result that may be negative, not an acceptance claim inferred from renamed files or fewer lines.
4. Pass focused regressions, strict OpenSpec validation, `pnpm check` and `pnpm test:all`; retain a clean final native inventory and disposable-installation cleanup.

## Capabilities

- New [ax-native-execution](specs/ax-native-execution/spec.md) specifies sole-backend execution, delegated platform ownership and the architecture comparison.
- Modified [repository-configuration](specs/repository-configuration/spec.md) specifies AX-native admission and readable legacy evidence.
