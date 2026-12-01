# Run Abra coding sandboxes on Google AX

## Outcome

A repository operator can select AX for new coding executions, pause an admitted OpenCode turn, restart Abra, and deliver the exact independently verified commit. AX takes over Task provisioning, reusable Workspace preparation, egress wiring and sandbox lifecycle. Abra keeps issue state, prompt admission, approvals, evidence and delivery. The decision to roll out depends on a side-by-side native journey and a demonstrated reduction in Abra-owned infrastructure work. [Architecture experiment](../../../../docs/design/abra-v2-architecture.html#validation) · [Direct Substrate baseline](../../../../docs/verification/sandbox-contract-cleanup.md)

## Scope and choices

- Qualify AX v0.4.0-rc.2 with matching CLI, server and runner. Record the tested Substrate pair. AX documents v1.0.0 and Abra uses v1.0.1. AX PostgreSQL belongs to AX. The Abra work graph stays in SQLite. Separate cluster enrollment from routine controller access. [Installation](https://github.com/google/ax/blob/v0.4.0-rc.2/docs/installation.md)
- Reuse the worker plugin and existing execution and observation interfaces. Explore, Apply and repair share a writer Task across distinct native assignments. Setup and verification use command-only custody. Review runs separately. Workspace preparation can be shared, while each checkout imports Abra’s pinned source bundle. Reserve the AX runner’s port 80 and a separate authenticated OpenCode port. [Composition](../../../../packages/runtime/src/sandbox/services.ts) · [Runner](https://github.com/google/ax/blob/v0.4.0-rc.2/docs/runner.md)
- Retain the selected backend per execution and the Task and actor identities per resource. Keep OpenCode model selection and existing acceptance gates. Use versioned AX Gateways for egress. Evaluate AX debug access for operators under the same ownership and revocation rules as preview access. [Task API](https://github.com/google/ax/blob/v0.4.0-rc.2/pkg/apis/v1alpha1/task.proto) · [Gateway API](https://github.com/google/ax/blob/v0.4.0-rc.2/pkg/apis/v1alpha1/gateway.proto)
- Deliver native and model credentials through the existing authenticated Substrate template API. AX Tasks reference a private per-actor template and carry only non-secret configuration and digests. Retain the stock runner and account for credential-template management in the adoption comparison.
- Pilot in an administratively isolated space. AX lifecycle RPCs address names and ingress can wake actors. Qualifying a shared trust boundary requires an enforceable binding to the original incarnation. Rollback selects direct Substrate for subsequent admissions and drains existing owners. [Routing limits](../../../../docs/supported-apis.md#substrate-application-previews-v101) · [AX networking](https://github.com/google/ax/blob/v0.4.0-rc.2/docs/networking.md)

## Acceptance

1. On both backends, lose the admission reply, pause mid-turn and restart. Pause inside a controlled native tool call. Its original invocation must complete after resume with no second dispatch, one admitted input and one candidate. Test AX’s volume profile first, then an AX-compatible memory template if needed. If neither passes, record command-only results in isolation, keep production on direct Substrate, and leave full rollout pending. [Snapshot implementation](https://github.com/google/ax/blob/v0.4.0-rc.2/internal/substrate/client.go)
2. Deliver a lightweight fix and a full OpenSpec change from disposable repositories. Retain matching candidate, check, Review and delivery heads, complete native history after retirement, and evidence that preview access ends at handoff. [Acceptance harness](../../../../scripts/sandbox/acceptance.py) · [History contract](../../../../docs/verification/worker-history.md)
3. Rehearse one-project cutover and rollback. Compare owned adapters, credentials, installation and recovery steps, startup time and leaked resources, including the cost of a custom template and runner if required. Broader rollout requires parity and a named operational or implementation responsibility AX actually removes.

## Capabilities

- Modified [repository-configuration](specs/repository-configuration/spec.md) adds backend selection, compatibility and rollback.
- New [ax-coding-execution](specs/ax-coding-execution/spec.md) covers AX qualification, custody, role handoff, evidence, access and retirement.
