# Keep multi-repository work and simplify hosting

## Outcome

Abra coordinates issues across repositories using ordinary dependencies in one installation. Each trusted team runs its own installation. Retire the campaign pilot, mission canvas and shared multi-team login/listener.

## Scope and choices

- Keep per-repository issues, atomic batch intake, project-lead scope, cross-repository dependency readiness, independent checks and per-repository delivery. A closed prerequisite releases the dependency. Operators needing cross-repository compatibility enforce it in their own integration CI. Remove campaign tables, gates in ordinary admission and publication, composite verifier, mission routes, config, commands and campaign-only tests. Keep contributor evaluation cases that still exercise supported work. [Dependency test](../../../packages/runtime/tests/unit/lifecycle.test.ts) · [Pilot results](../../../docs/verification/mission-pilot-results.md)
- Remove shared OIDC/Dex login, group routing, team manifests/listener, shared session and cell-specific preview glue. Keep local workspace ownership, private controller and AX authentication, local preview isolation and explicit home selection. An obsolete shared-listener request must fail closed before serving anything. The operator restricts each loopback installation to its trusted operators. Separate origins alone provide no team authentication. Refuse both an explicit obsolete manifest and a previously marked team home before local bootstrap. [Listener](../../../packages/runtime/src/web/team-installation.ts) · [Original hosting change](../add-oidc-team-workspaces/proposal.md)
- Fresh installations only. Cut obsolete schema and public options instead of retaining dormant pilot flags. Existing external resources are outside the cutover. Pair this change with the [existing legacy cleanup](../remove-repository-legacy-paths/proposal.md). Retain historical experiment results.

## Acceptance

With API and web registered, a batch can link issues across them. Starting web fails until its API dependency closes. After closure the normal workflow can run and deliver independently. A local operator can attach, approve, inspect evidence and open an authorized preview. Old team manifests, foreign origins, cookies and retired routes cannot select a controller or expose work.

## Capabilities

- [batch-work-intake](specs/batch-work-intake/spec.md) retains cross-repository coordination.
- [execution-coordination](specs/execution-coordination/spec.md), [multi-repository-campaigns](specs/multi-repository-campaigns/spec.md), [mission-canvas](specs/mission-canvas/spec.md) and [tenant-cell-pilot](specs/tenant-cell-pilot/spec.md) retire the [pilot deltas](../pilot-evaluated-multi-repository-missions/proposal.md).
- [team-workspace-access](specs/team-workspace-access/spec.md) removes shared hosting and [evaluation-corpus](specs/evaluation-corpus/spec.md) keeps the reusable contributor checks. Reconcile predecessor deltas before applying these removals.
