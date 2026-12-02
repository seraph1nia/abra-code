# Tasks

## 1. Establish regression and cleanup proof

- [x] 1.1 Retain a baseline for interrupted enrollment, gateway storage/credential drift, cross-workload Task reuse and the provider `:8443` disagreement; each case demonstrates its current failure without changing a real installation.
- [x] 1.2 Prove the replacement native cleanup adapter's complete lifecycle on the pinned Node: handle acquisition before ownership inspection, TERM/KILL, bounded exit polling, release of all descriptors, nested/reparented children and untouched sentinels. Missing symbols, failed ownership reads and interrupted polling fail safely before native allocation. Follow the stable-process constraint and FFI preference in the proposal; a signal-zero probe alone does not complete this task.

Optional hints: [Enrollment](../../../scripts/sandbox/ax_enroll.py) creates before saving receipts; [gateway reuse](../../../scripts/sandbox/ax_gateway.py) compares only selected container fields. [Current cleanup](../../../scripts/sandbox/acceptance.py) pins pidfds before reading ownership. Node 26.13.0 exposes `node:ffi` and the local libc probe succeeded, but the complete cleanup sequence still needs focused proof. Keep this adapter acceptance-only; production runtime must not import it.

## 2. Establish generated and canonical AX contracts

- [x] 2.1 Reproduce committed TypeScript AX message schemas and service definitions offline from the pinned descriptor and imports using the proposal's local Buf/Protobuf-ES toolchain; verification detects changed, stale, missing and extra output without rewriting source.
- [x] 2.2 Route production, qualification and fixture callers through generated typed AX operations; invalid method/request examples fail type checking, handwritten wire-shape duplication and string/unknown dispatch disappear, and custody checks plus read-only retry versus uncertain-mutation behavior remain verified.
- [x] 2.3 Verify response projections preserve enum, optional/default and canonical hashing semantics, including AX-assigned session IDs; equivalent requests/responses agree while actual launch/resource drift and replaced identities are rejected.
- [x] 2.4 Make managed creation and qualification use one launch implementation; writer/command mode is explicit and bound into intent v3. Both cross-workload reuse directions refuse before access or replacement allocation, and same-workload lost-reply recovery still succeeds once.
- [x] 2.5 Make enrollment and qualification consume the same public input/declaration contracts. One accepted/refused corpus proves agreement for provider `:8443`, supported default HTTPS, nested credential values, forwarding collisions, reserved ports, release mismatch and required/duplicate/oversized declarations; invalid enrollment performs no external or private-material writes.

Optional hints: [Descriptor provenance](../../../packages/runtime/src/sandbox/ax-api/README.md) already pins the complete ABI; generation needs no new protocol registry. [AX](../../../packages/runtime/src/sandbox/ax.ts) and [qualification](../../../packages/runtime/src/sandbox/ax-qualification.ts) duplicate startup/environment/intent construction. [Enrollment observations](../../../packages/runtime/src/sandbox/ax-observations.ts), [provider rules](../../../packages/runtime/src/sandbox/ax-contract.ts) and [configuration ports](../../../packages/runtime/src/config/contracts.ts) already own the runtime contracts. Share domain validation without moving administrator execution into runtime admission.

## 3. Replace controller credentials and enrollment

- [x] 3.1 Controller renewal runs in scoped TypeScript with no copied Python executable; real filesystem/crypto/process tests retain concurrency, incomplete-file recovery, expiry/backoff, invalid audience/key refusal, revocation, identity conflicts and lock-owner-death behavior. Failures preserve last valid material and emit bounded health data without admin or model Secret access.
- [x] 3.2 Fresh enrollment emits application enrollment v2, private operation evidence and supported configuration; all existing application/shared-resource conflicts are checked before publication, native default grants and unrelated sentinels remain intact, and no competing platform installer or worker pool is introduced.
- [x] 3.3 Interrupt or lose replies at Kubernetes/profile creation, ingress/viewer/isolation mutation and private credential/config publication boundaries; retries reconcile original effects without duplicate creation or key rotation. Changed captured UIDs, conflicting recipes and uncertain ownership refuse without adoption or destructive recovery.
- [x] 3.4 Worker publication retains its documented command and immutable image output using TypeScript; matching native registry resources are reused and foreign/conflicting resources are reported without replacement.

Optional hints: [Credential material](../../../scripts/sandbox/credential_material.py), [renewal](../../../scripts/sandbox/ax_credentials.py), [runtime consumption](../../../packages/runtime/src/sandbox/credentials.ts) and [seven credential scenarios](../../../packages/runtime/tests/helpers/credential_manager_test.py) define existing behavior. Reuse [kernel locking](../../../packages/runtime/src/storage/lock.ts). Native memory profiles lack owner labels, so pending-operation reconciliation needs retained preflight evidence and exclusive enrollment rather than label-only adoption. [Worker publication](../../../scripts/sandbox/ax_worker.py) also serves disposable acceptance.

## 4. Preserve and validate gateway state

- [x] 4.1 Gateway preparation in TypeScript validates the full relied-upon operative configuration of every existing resource before mutation. Persistence, credential/TLS sources, mounts, security, service routing and network-policy drift refuse; matching server defaults and explicitly allowed operational states reuse current resources.
- [x] 4.2 Existing gateway commands retain explicit upstream login, one token writer, strict origin TLS, model-scoped keys, streaming/tool probes, quiesced export/restore/recover and selected Compose import behavior. Restart and recovery use the latest refreshed login and existing keys, preserving source volumes/backups and refusing foreign resources or stale-state overwrite.

Optional hints: [Gateway implementation and tests](../../../scripts/sandbox/ax_gateway.py) contain the current lifecycle contract; the two [existing tests](../../../scripts/sandbox/test_ax_gateway.py) are not routinely discovered. Preserve upstream login delegation rather than implementing authentication in Abra. Keep complete-manifest comparison scoped to authored operative fields with explicit default/operational allowances, not a generic recursive diff framework.

## 5. Replace acceptance and remove Python

- [x] 5.1 The TypeScript disposable runner preserves all existing case selections, native AX lifecycle setup, private source-bound evidence, command timeout/interruption handling, safe process cleanup from task 1.2, secret scans and final inventory. If latest transferred gateway state cannot be returned, it preserves recovery state and reports incomplete cleanup.
- [x] 5.2 Remove every Abra-owned `.py` implementation/test and Python subprocess bridge, including private-state helper copying and stale entrypoints. Existing pnpm command names/purposes remain usable; upstream LiteLLM login and native dependency build prerequisites remain documented exceptions, with no new Abra-authored Python shim.
- [x] 5.3 Normal test discovery and CI execute the former enrollment, gateway, credential and acceptance-runner behavior coverage plus the new regressions. Local failure-path tests need no live AX cluster, personal credentials or paid provider; expensive native journeys remain explicitly selected.

Optional hints: The removed inventory was `scripts/sandbox/{acceptance,ax_credentials,ax_enroll,ax_gateway,ax_worker,credential_material,test_acceptance,test_ax_enroll,test_ax_gateway}.py` plus `packages/runtime/tests/helpers/credential_manager_test.py`. The [credential tests](../../../packages/runtime/tests/integration/sandbox-credentials.test.ts) and [runner tests](../../../scripts/sandbox/acceptance.test.ts) now exercise TypeScript directly. Preserve behavior rather than preserving test-file counts or copying each Python function into another wrapper.

## 6. Verify and document the clean cutover

- [x] 6.1 New qualification v4 binds the generated/canonical launch contract, workload and actual access inputs. Intent v2, qualification v3 and enrollment v1 are preserved but unavailable for active execution with specific cleanup/fresh-state diagnostics; no compatibility migration, inferred authority, automatic reset or startup deletion is introduced.
- [x] 6.2 Current setup/recovery/testing docs and examples describe the generated-contract workflow, TypeScript commands, explicit owned-work cleanup/fresh enrollment and remaining upstream dependencies. A disposable cutover proves that current model login/keys, backups and unrelated resources survive; historical receipts remain historical.
- [x] 6.3 On the final source, record strict OpenSpec validation, offline generation verification, `pnpm check`, `pnpm test:all`, plugin build and license evidence checks. Make required generation verification part of normal checks/CI; retain final results without replacing native evidence with routine-test results.
- [ ] 6.4 Run source-bound disposable native acceptance through the replacement runner, retaining all existing selected AX journeys, enrollment recovery, direct/subscription isolation, memory continuity, exact-source checks/Review, previews/history, gateway persistence/recovery and owned cleanup. Missing prerequisites remain explicitly unverified; no fixture pushes to user remotes or substitutes another provider.

Optional hints: [Testing guidance](../../../.agents/skills/testing/SKILL.md) calls for focused checks while editing and one final broad verification, widened only for concrete uncertainty. [Native acceptance](../../../docs/verification/ax-native-execution.md) and [supported API evidence](../../../docs/supported-apis.md) retain platform constraints. Generated sources are generated; keep authored modules focused and avoid adding new files over 1,000 lines merely by porting scripts together.

Plan review question: Could a simpler implementation satisfy every accepted scenario and still earn each checkbox? Delete duplicated policy/construction and subprocess helpers; do not replace them with a generic orchestration framework.

After implementation, archive only when requested, using the normal OpenSpec workflow.
