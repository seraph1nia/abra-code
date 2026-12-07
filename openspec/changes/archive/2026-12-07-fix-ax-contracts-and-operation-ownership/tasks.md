# Tasks

## 1. Baseline

- [x] 1.1 Record the starting revision and supplied workspace edits; establish focused evidence for issuer termination and nested AX expiry before changing those behaviors. Reuse earlier check results only where the starting source still matches.

Optional hint: The [completed modernization verification](../modernize-effect-runtime-incrementally/verification.md) records `pnpm check`, 825 passing routine tests with 3 skipped, and seven separately passing native tests. Its native `kind` compatibility fix and replacement-test argument forwarding are completed prerequisite work to preserve. Those results do not cover the two remaining ownership defects or subsequent source edits.

## 2. Credential cleanup retains renewal ownership

- [x] 2.1 Cancellation and timeout of a real issuer that ignores graceful termination leave no owned live process or pipe holder before the renewal settles, including a same-group descendant that survives leader exit.
- [x] 2.2 A competing renewal cannot enter its issuer during the first renewal's cancellation cleanup; cancellation before publication preserves the committed credential generation, and a later independent renewal succeeds after confirmed cleanup.
- [x] 2.3 Successful private stdin/binary output, bounded output overflow and safe diagnostics remain compatible; cleanup uncertainty cannot be mistaken for successful termination or disclose private payloads, as specified in [execution-coordination](specs/execution-coordination/spec.md).

Optional hint: [privateCommand](../../../packages/runtime/src/sandbox/credential-material.ts) must not settle on an abort error before confirmed process closure. The existing [credential interruption test](../../../packages/runtime/tests/integration/sandbox-credentials.test.ts) uses a Promise-only fake issuer and cannot prove real process or lock-release ordering. [ProcessRunner](../../../packages/runtime/src/process.ts) and its integration tests show scoped process primitives, but reuse alone is not proof of descendant cleanup. Use observable process/lock handshakes and immediate fixture cleanup registration rather than exact-duration assertions.

## 3. AX nesting cannot reset operation lifetime

- [x] 3.1 The operation-scoped execution interface binds the deadline and cancellation once; nested calls cannot omit ownership or provide a fresh timeout. Migrate existing TaskOperations/Ax callers and remove the dual-mode nested budget interface, as required by the [proposal's execution choice](proposal.md#scope-and-choices).
- [x] 3.2 Nested custody, mutation, readiness, retry and pagination scenarios consume one elapsed budget; releasing a stalled acquisition or uncooperative RPC after expiry cannot dispatch further work. Cover both expiry and explicit cancellation through the new nested interface.
- [x] 3.3 Independent callers still recover through shared acquisition, eligible reads alone retry, already-dispatched mutations retain uncertainty, and expected errors versus defects keep their existing classification under [ax-native-execution](specs/ax-native-execution/spec.md).

Optional hint: [ax-budget.test.ts](../../../packages/runtime/tests/unit/ax-budget.test.ts) currently passes the budget manually in every nested positive scenario. The review reproduction omitted it from a nested call, observed the outer timeout, then released acquisition and observed a late mocked mutation. Test the resulting interface so deadline inheritance no longer depends on remembering that argument.

## 4. Verification and evidence

- [x] 4.1 Run the focused credential subprocess/lock and AX-budget suites during implementation; verify package consumers across the AX/runtime seam and preserve the existing native declaration regression, then run `pnpm check` and `pnpm test:all` once on finished code. Retain the actual outcomes and update affected API evidence if the implemented process contract changes.
- [x] 4.2 Record fresh native acceptance status for this change using the [disposable verification recipe](../../../docs/verification/README.md): run the applicable extended AX journeys when a qualified environment is available, and identify any unavailable prerequisite and skipped journey explicitly. Keep the predecessor's completed acceptance intact; its earlier evidence does not verify this change's later source edits.

Plan review check: Can a simpler implementation satisfy every accepted scenario and still earn each checkbox? Yes: implementation details remain open except the single bound execution interface and termination-before-lock-release constraints. Prefer deleting budget modes and reusing proven process primitives over adding parallel abstractions.

Post-archive follow-up:

- Keep this change's added requirement names distinct from the completed but unsynced modernization deltas when syncing either change; preserve the predecessor's completion and evidence.
