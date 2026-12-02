# Tasks

## 1. Prove the private routes on stock AX local

- [x] 1.1 Demonstrate a stable host-reachable private route on the pinned disposable Linux installation for AX HTTP/2 gRPC, authenticated Substrate API reads and actor-router CONNECT, including streamed traffic and reconnect. Record addresses, TLS names and non-secret evidence. Require no cluster recreation, source patch or public plaintext listener.
- [x] 1.2 Prove unauthorized host, unrelated pod and worker identities cannot use AX via the entry point or direct backend. Exercise native recovery in an explicit isolated maintenance window with Abra quiesced and unrelated workloads and clients excluded. Restore restrictive ingress, pass negative probes and requalify before reopening. Gate rollout on this evidence.
- [x] 1.3 Document the selected exposure, certificate and trust ownership, setup prerequisites, maintenance containment and recovery procedure. Preserve stock Studio administrator access.

Hint: [Native recovery](../../../docs/supported-apis.md#ax-coding-execution-v040-rc2) can reapply policy. A negative probe after enrollment alone misses that interval.

## 2. Enroll and consume endpoints

- [x] 2.1 Publish versioned, installation-bound endpoint configuration and private credential references; update schemas, examples, config validation, qualification fingerprints, doctor and operator guidance. A wrong peer, changed trust or replaced installation prevents mutation.
- [x] 2.2 Show interrupted enrollment retries reconcile the original resources. Keep port-only retained records readable with actionable re-enrollment status. Prove a quiesced same-installation cutover resumes existing work with the same Task, session and approval evidence; partial publication grants no admission.
- [x] 2.3 Replace the AX and Substrate routine forwards, cached loopback assumptions and TCP-only readiness checks across execution, diagnostics, qualification, previews and observation. Start and stop during pending acquisition with zero child forwards and no leaked connections.
- [x] 2.4 Verify credential renewal, TLS peer and client identity checks, native token audience and router CONNECT on the new endpoints. A rotated credential works for new connections; expiration or an unavailable route produces a typed failure. Preserve incoming interruption and uncertain-mutation semantics.
- [x] 2.5 Remove routine port-forward permissions in both namespaces and prove effective RBAC denies them. Keep least-privilege certificate renewal functional. Retire only obsolete owned routing resources and reconcile documentation and pending credential-lifecycle expectations with the new reconnect behavior.

Hint: [Client manifests](../../../scripts/sandbox/client.yaml) and [enrollment resources](../../../packages/runtime/src/operator/ax/enrollment-resources.ts) grant access separately. The projected identity read by renewal currently lives in controller-tunnel.

## 3. Repair Task lifetime and Git evidence handling

- [x] 3.1 Pin interruption during pending resume, failed or defective capture, and failed or uncertain suspension. Through retirement and restart verify the original Task is stopped or durably pending reconciliation. Require complete archives for all shared sessions and confirmed suspension before deletion.
- [x] 3.2 Consolidate temporary archive access under scoped ownership using Effect v4 interruption and release semantics. Prove no blind mutation retry, same-name replacement action or change to persistent operator-requested resume.
- [x] 3.3 Share commit and tree resolution from a Git-owned module across candidate, planning, setup and read-model callers. Cover SHA-1, SHA-256, malformed success, command failure and valid-but-mismatched evidence through callers. Preserve object-kind checks and safe ref arguments.

## 4. Establish workspace interfaces

- [x] 4.1 Execution and qualification import the private AX workspace through explicit exports. Verify the pinned descriptor during scoped acquisition and prove imports perform no IO. Preserve release generation, build assets, protocol checks and native custody semantics with no imports back into runtime, apps or operator administration.
- [x] 4.2 Keep enrollment, platform grants and CLI composition under operator ownership. Keep assignment, approval and retirement policy behind existing workflow interfaces. Verify normal command entry points and that the routine client loads without enrollment utilities.
- [x] 4.3 Put reusable renderer preparation and verified bundle reading in the renderer package. Keep browser inputs with the app and receipts with runtime. Verify moved source inputs, stale or tampered bundles, bounded reads, and export of retained portable documents.
- [x] 4.4 Put captured-message encoding and parsing in one pure contracts module. Exercise plain, selected, thought, combined and malformed retained text through gateway, presentation and memory consumers.
- [x] 4.5 Name agent definition preparation, native tool registration and catalog modules by responsibility. Preserve existing authoring imports, typed source failures, scope release, replay and output validation.
- [x] 4.6 Move browser-only form, navigation and observation tests into the web workspace; retain cross-package ownership and integration coverage. Verify consumers before retiring unused subpaths. Check all affected package exports and app builds through their normal entry points.

## 5. Verify the complete change

- [x] 5.1 Run focused regressions, strict OpenSpec validation, workspace build, pnpm check and pnpm test:all against the final source.
- [x] 5.2 Retain a disposable native journey covering enrollment, qualification, writing, preview, verification, archive recovery and retirement with routine forward grants denied and subprocess evidence showing zero routine forwards. Include restart, rotation, wrong-installation refusal, independent Studio operation and failed-cutover recovery.

The initial [endpoint feasibility](../../../docs/verification/evidence/ax-endpoints/feasibility.json)
showed that native recovery restores broad ingress. The accepted deployment uses
a dedicated trusted local cluster and an explicit isolated maintenance window.
The subsequent [native validation](../../../docs/verification/evidence/ax-endpoints/native-validation.json)
records restrictive ingress restoration, successful endpoint qualification,
unauthorized-client refusals, streamed router traffic, credential rotation,
interrupted enrollment recovery and retained Task/session identity.

Task 2.2 is backed by the [real approval cutover](../../../docs/verification/evidence/ax-endpoints/approval-cutover.json):
the port-only record, original Task/session and pending native approval survived
explicit enrollment, fresh qualification and controller restart; the same form
was then answered and the original actor completed Apply and retirement.

The [completed native acceptance](../../../docs/verification/evidence/ax-endpoints/native-acceptance.json)
verifies all 14 native scenarios across the full pass and targeted fixture rerun.
Production sources were identical between those runs. Both gateway-state returns
preserved keys and existing backups; both disposable clusters, owned children and
private fixture directories were cleaned up. The original fixture failures and
their corrected final-source results remain retained in the verification record.
