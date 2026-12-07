# Retire campaigns and the mission canvas

## Outcome

Abra coordinates issues across repositories using ordinary dependencies in one installation. Retire the campaign pilot and mission canvas while keeping signed-in team collaboration.

## Scope and choices

- Keep per-repository issues, atomic batch intake, project-lead scope, cross-repository dependency readiness, independent checks and per-repository delivery. A closed prerequisite releases the dependency. Operators needing cross-repository compatibility enforce it in their own integration CI. Remove campaign tables, gates in ordinary admission and publication, composite verifier, mission routes, config, commands and campaign-only tests. Keep contributor evaluation cases that still exercise supported work. [Dependency test](../../../../packages/runtime/tests/unit/lifecycle.test.ts) · [Pilot results](../../../../docs/verification/mission-pilot-results.md)
- Preserve OIDC/Dex sign-in, group routing, team isolation, revocable sessions and authorized previews for the supported team installation. [Team access](../2026-12-07-add-oidc-team-workspaces/proposal.md) · [Team boundaries](../2026-12-07-harden-team-workspace-boundaries/proposal.md)
- Fresh installations only. Cut obsolete schema and public options instead of retaining dormant pilot flags. Use a separate fresh graph and state root. The previous graph version is refused before mutation and remains available to its original installation. Pair this change with the [existing legacy cleanup](../2026-12-07-remove-repository-legacy-paths/proposal.md). Retain historical experiment results.

## Acceptance

With API and web registered, a batch can link issues across them. Starting web fails until its API dependency closes. After closure the normal workflow can run and deliver independently. Alice and Bob sign in separately to Payments. Bob finds Alice’s task and continues its conversation. Carol signs in to Search and cannot access the task by search or direct link. Fresh configuration and command discovery omit the retired pilot, and its mission endpoint refuses reads. A valid same-team preview remains accessible to Bob when Alice signs out, and Alice’s access is revoked.

## Capabilities

- [batch-work-intake](specs/batch-work-intake/spec.md) retains cross-repository coordination.
- [execution-coordination](specs/execution-coordination/spec.md), [multi-repository-campaigns](specs/multi-repository-campaigns/spec.md) and [mission-canvas](specs/mission-canvas/spec.md) retire campaign coordination and presentation from the [pilot deltas](../2026-12-07-pilot-evaluated-multi-repository-missions/proposal.md).
- [tenant-cell-pilot](specs/tenant-cell-pilot/spec.md) keeps cell isolation for current work evidence. [evaluation-corpus](specs/evaluation-corpus/spec.md) keeps the reusable contributor checks. Reconcile predecessor deltas before applying these changes.
