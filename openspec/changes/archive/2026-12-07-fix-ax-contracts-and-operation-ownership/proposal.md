# Enforce credential and AX operation ownership

## Outcome

Fix the two remaining findings from review of `5cf9723`: canceled credential issuer processes must stop before renewal ownership ends, and nested AX work must inherit one deadline without an optional calling convention.

Native declaration compatibility is already fixed and verified by [modernize-effect-runtime-incrementally](../modernize-effect-runtime-incrementally/verification.md#disposable-live-ax-acceptance). That change has completed all 95 tasks, including seven passing native acceptance tests. This follow-up preserves its compatibility fix and evidence without duplicating that work.

## Scope and choices

- **Own termination through lock release.** [privateCommand](../../../packages/runtime/src/sandbox/credential-material.ts) currently rejects on abort before its child necessarily exits; [CredentialManager.ensure](../../../packages/runtime/src/sandbox/credential-renewal.ts) then releases its lock. Await owned process-group/pipe cleanup with bounded escalation on the existing [POSIX host scope](../../../docs/operations.md#native-lock-binding). Retain private Buffer/stdin handling and sanitized errors. Reuse [ProcessRunner's](../../../packages/runtime/src/process.ts) scoped primitives only after a same-group descendant fixture proves termination after leader exit; its public diagnostics are unsuitable for private issuer payloads. Windows support and hostile process-session escape containment are outside this change.
- **Bind execution once.** Replace the optional/number budget modes in [TaskOperations](../../../packages/ax/src/tasks.ts) and forwarding in [Ax](../../../packages/runtime/src/sandbox/ax.ts) with one operation-scoped executor whose nested calls cannot create fresh deadlines. Keep top-level Promise callers, shared connection acquisition, supplied Clock, read-only retry policy, custody checks and mutation uncertainty. Do not retain a parallel legacy budget API.
- The completed modernization change remains unarchived, with its deltas unsynced. This follow-up adds distinct requirements for the remaining ownership defects and leaves its completion and retained evidence intact. No credential format, launch identity, authorization policy or native protocol migration is needed.

## Acceptance

- Canceling an issuer that ignores graceful termination leaves no owned live child or same-group descendant/pipe holder when renewal settles, including after leader exit. A competing renewal cannot enter its issuer while the first still owns live process work; the committed credential generation remains intact when cancellation occurs before publication.
- Nested custody reads, mutations, readiness and pagination consume the original deadline. After cancellation or expiry, releasing stalled work cannot dispatch another mutation; an independent caller can still recover. The internal nested interface offers no timeout override or budget omission mode.
- Focused real-process/lock and AX-budget regressions pass, followed by `pnpm check` and `pnpm test:all`; the existing native declaration regression remains passing. Record applicable disposable live AX results for the changed code separately from the predecessor's completed acceptance; earlier evidence does not verify later edits and skipped tests are not passing native acceptance. Follow the [verification recipe](../../../docs/verification/README.md).

## Capabilities

- Modified: [execution-coordination](specs/execution-coordination/spec.md) — credential subprocess termination before renewal ownership release.
- Modified: [ax-native-execution](specs/ax-native-execution/spec.md) — nested operation ownership that cannot reset deadlines.
