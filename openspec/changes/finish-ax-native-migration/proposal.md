# Finish the AX migration as the supported execution architecture

## Outcome

Develop and operate Abra against one AX execution contract, with usable persistent setup and diagnostics. The experiment already removed the direct backend; this change removes its compatibility scaffolding and finishes adoption. Pre-AX and private-template adapter state may break: this greenfield project requires no migration, legacy history reader or rollback backend. [Current comparison](../../../docs/design/ax-native-comparison.md)

## Scope and choices

- Use one AX environment and require captured AX Task custody for every provisioned worker, verifier and setup resource. Remove legacy environment unions, private-template fields, drain branches and ordinary fixtures that omit AX identity. Preparation intents may precede allocation; they must not impersonate provisioned resources. [Contracts](../../../packages/runtime/src/storage/contracts.ts) · [Runtime](../../../packages/runtime/src/sandbox/ax.ts)
- Reject unsupported experimental records through ordinary bounded record diagnostics; do not strip obsolete fields, invent custody, migrate or silently reset data. A fresh installation/reset is the supported transition. This permission concerns execution-platform compatibility, not unrelated legacy product features or automatic deletion of existing resources.
- Provide explicit administrator installation/publication followed by routine enrollment/qualification for a prepared isolated cluster, reusing upstream AX installation and the worker-image pipeline. Check ownership and conflicts before writes; treat shared credential-provider policy and HTTPS trust as operator prerequisites, not implicit repair targets. Emit persistent repository configuration. Probe-owned resources must not rotate existing model keys or replace existing work. [Setup limitation](../../../docs/verification/ax-native-execution.md#installation-and-trust-boundary) · [Disposable installer](../../../scripts/sandbox/ax_install.py)
- Qualification must test the actual image, Workspace and access boundary, and bind its receipt to the relied-upon Workspace/profile, Gateway declarations, enrollment and access-policy identities. The current receipt omits Gateway binding; changing that configuration must invalidate admission. Credential-value rotation alone does not change a bound secret reference. [Current receipt and admission](../../../packages/runtime/src/sandbox/ax.ts)
  Policy inputs are a finite named set: controller Roles/Bindings, AX API isolation NetworkPolicy, Substrate viewer binding, credential-provider namespace policy and applicable public HTTPS trust declarations. Routine access observes their identities/content with scoped reads; no effective-RBAC analyzer is included.
- Make `doctor` report AX access, captured installation, shared-resource and qualification readiness without provisioning, resuming or repairing work. Consolidate pinned version/qualification contracts used by setup, runtime and acceptance; keep the currently qualified upstream versions. [Doctor](../../../packages/runtime/src/cli/doctor.ts)
- Retain authenticated Substrate networking for OpenCode and iframe previews, worker observations and exceptional physical-absence checks. Retain source ordering, role/assignment custody, memory continuity, credential isolation and exact-head delivery gates. No new custom control plane, credential broker, Helm chart, multi-controller support or upstream upgrade is included.
- Make current docs and main specs describe the final AX contract. Preserve comparison receipts as historical evidence. Supersede `integrate-ax-coding-execution` and `refactor-to-ax-native-execution` without publishing their obsolete deltas; archive those completed changes with spec synchronization skipped before publishing this change's final deltas. Narrow the existing durable-record compatibility requirements only for the removed execution formats.

## Acceptance

1. Authored configuration and supported saved worker resources use one AX shape. Old execution formats and missing custody are rejected before resource access; no legacy reader, backend selection or drain path remains.
2. An operator can enroll and qualify a fresh persistent installation, restart Abra and run managed work without acceptance-fixture paths or hand-authored qualification receipts. Repetition reuses matching setup or reports a conflict. Failed qualification grants no new authority and cleans only its probes.
3. Diagnostics distinguish missing setup, denied access, identity drift and unqualified resources. Existing AX restart, lost-reply recovery, checks/Review, iframe HTTP/WebSocket preview revocation, history and retirement contracts pass with valid AX fixtures.
4. Final specs/docs agree on the clean break; focused regressions, native acceptance, `pnpm check`, `pnpm test:all` and strict OpenSpec validation pass. No code-size reduction is an acceptance threshold.

## Capabilities

- New [ax-native-execution](specs/ax-native-execution/spec.md): permanent AX execution, operator setup, qualification and diagnostics.
- Modified [repository-configuration](specs/repository-configuration/spec.md): AX-only declarations and admission.
- Modified [typed-contracts](specs/typed-contracts/spec.md): explicit unsupported experimental execution formats, retaining current AX evidence guarantees.
