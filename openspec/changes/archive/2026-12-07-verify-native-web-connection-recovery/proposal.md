# Verify native web connection recovery

## Outcome

Make the existing native web connection guarantees safer to change by covering the remaining recovery races through the current backend interface. Keep connection policy inside `NativeWebBackend`; extracting another module would add little caller leverage today.

## Scope and choices

- Add focused deterministic regressions alongside `packages/runtime/tests/unit/workspace-gateway.test.ts`, reusing the existing native-client test seam. Exercise the real backend and feed together where stream recovery is the behavior under test.
- Preserve existing endpoint/session checks, shared discovery, identity-sensitive invalidation, read retry limits and uncertain-write handling. The session reader already receives an authorized connection; the feed already owns resubscription, backoff and disposal.
- Cover observable outcomes and native call counts rather than private cache state. Use controlled completion and the existing test clock instead of wall-clock sleeps or a general test harness.
- Target tests and their smallest necessary fixtures. If a regression proves a violation of these existing guarantees, include only the local correction needed to make it pass. No module extraction, new interface, transport policy, dependency, persistent state or browser journey is planned.

## Acceptance

- After a replacement client is established, a delayed failure from an older request or event subscription cannot cause a subsequent read to discard that replacement or discover another client unnecessarily.
- Initial connection and existing session-revalidation paths reject a changed agent, checkout or supervisor-home marker. This does not add session reads to cached operation paths.
- After both clean stream closure and transport failure, a native backend/feed regression proves a new subscription within the existing retry bound and a subsequent native change becoming visible before fallback polling could explain it. A failed old transport exercises replacement endpoint discovery. Recovery preserves the same supervisor identity and submits or interrupts no native work; closing the feed during recovery leaves no owned retries, reads or subscriptions active.
- Existing concurrent-read recovery, single-attempt uncertain writes and typed domain refusal behavior remain covered. A recognized domain refusal does not trigger connection discovery or replay.
- Focused regressions and the repository's required final checks pass.

## Capabilities

No new or modified specification-level capabilities; `.openspec.yaml` declares `skip_specs: true`. This strengthens evidence for existing contracts:

- [Reconnect observation after termination](../../specs/work-visibility/spec.md#requirement-reconnect-observation-after-termination).
- [User reconnects after service restart](../../specs/native-supervision/spec.md#scenario-user-reconnects-after-service-restart).
- [Documented native recovery and error behavior](../../../docs/web-workspace.md#state-and-transport).

Implementation evidence: [connection ownership and retry rules](../../../packages/runtime/src/web/backend.ts), [stream invalidation](../../../packages/runtime/src/web/native-changes.ts), [feed recovery](../../../packages/runtime/src/web/agent.ts), [existing backend regression](../../../packages/runtime/tests/unit/workspace-gateway.test.ts), and [existing feed tests](../../../packages/runtime/tests/fast/web-agent.test.ts).
