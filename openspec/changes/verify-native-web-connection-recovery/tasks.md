# Tasks

## 1. Connection recovery evidence

Before editing, establish the affected baseline with `pnpm test:one packages/runtime/tests/unit/workspace-gateway.test.ts packages/runtime/tests/fast/web-agent.test.ts`. Keep the existing backend interface and feed ownership described in [the proposal](proposal.md#scope-and-choices). Prefer the smallest tests and fixtures that prove the outcomes below; make a local production correction only when a regression demonstrates an existing-contract violation.

- [x] 1.1 Prove that delayed failures from an older request and an older event subscription leave the replacement client usable without another discovery; prove that a recognized domain refusal neither rediscovers nor replays, while the existing shared-read-recovery and single-attempt uncertain-write regression still passes.

  Optional hint: `NativeWebBackend.forget` compares client identity; `nativeChanges` receives that invalidation callback. The existing recovery test in `packages/runtime/tests/unit/workspace-gateway.test.ts` already counts discovery and submissions, so private-cache assertions are unnecessary.

- [x] 1.2 Prove that initial acquisition and the existing session-revalidation path reject a changed agent, checkout or supervisor-home marker, without issuing a downstream operation against that rejected identity or adding verification reads to cached operation paths.

  Optional hint: `connection()` and `client()` in `packages/runtime/src/web/backend.ts` deliberately have different validation behavior. Exercise the existing authorized-reader path for revalidation rather than imposing a new policy on every operation.

- [x] 1.3 Prove that the real native backend and workspace feed together resubscribe within the existing retry bound after both clean stream closure and transport failure, and make a subsequent native change visible before fallback polling could explain it; retain the original supervisor identity, perform no native submission or interrupt, and prove that disposing during recovery prevents subsequent owned reads and subscriptions.

  Optional hint: `packages/runtime/tests/fast/web-agent.test.ts` covers feed recovery with a fixture backend, and `packages/runtime/tests/unit/workspace-gateway.test.ts` covers actual backend rediscovery separately. Reuse those patterns to close the composition gap. Clean closure requires resubscription, not unconditional client invalidation; a failed old transport is what should exercise endpoint rediscovery. Controlled completions and the existing test clock avoid timing-dependent assertions.

## 2. Verification

- [x] 2.1 Record passing focused regressions and run `pnpm check` and `pnpm test:all` once on the finished change; confirm the diff contains only the focused tests, minimal fixtures, and any demonstrated local correction, with no new connection module or dependency.

Verification on 2026-11-30:

- Baseline: 19 tests passed across the existing gateway and feed test files.
- Focused verification: 30 tests passed across those files and `packages/runtime/tests/unit/web-connection-recovery.test.ts`, including 11 new regressions. No production correction was needed.
- `pnpm test:all`: 158 files passed; 706 tests passed and 2 skipped.
- Repository-wide lint, package checks, root type checking and both Effect diagnostic checks passed.
- `pnpm check` passed after user-authorized formatting of the unrelated `docs/design/abra-v2-architecture.html`, which appeared during implementation. The recovery change contains only the focused test file and planning artifacts; no production module or dependency changed.
- Full-suite and aggregate-check logs: `/tmp/abra-web-connection-verification.TBJY41/`.
