# Tasks

## 1. Establish one supported local platform contract

- [x] 1.1 Reconcile the pending installation/version/lifecycle work in `finish-ax-native-migration` with this successor, preserving completed AX-only cleanup and required application guarantees. Planning and eventual main specs identify one owner for each remaining outcome without checking off unimplemented predecessor work or shipping two setup paths.
- [x] 1.2 Setup, runtime admission, qualification and acceptance agree on AX v0.4.0-rc.2, its embedded Substrate v1.0.0 and compatible Studio v0.4.0-rc.2; verified release/image provenance is retained and independently selected Substrate versions or incompatible receipts cannot authorize work.

Optional hint: [the in-progress release contract](../../../packages/runtime/src/sandbox/ax-release.json) now pins AX-bundled Substrate v1.0.0 (the removed prototype selected v1.0.1). [AX's rc.2 installer](https://github.com/google/ax/blob/v0.4.0-rc.2/install.sh) defaults Studio to rc.1 and exposes a supported version override. Match the AX and Studio APIs without patching either upstream.

## 2. Make native AX setup usable for persistent work

- [x] 2.1 A fresh supported Linux installation can run the documented stock AX setup, enroll Abra resources and emit persistent repository configuration usable after restart. Normal setup uses the Studio-compatible default local cluster and does not depend on fixture paths or hand-authored receipts.
- [x] 2.2 Existing matching installations are reused; conflicting cluster/context/registry identities are reported without replacement. Repeated, interrupted and failed enrollment preserves existing Tasks, credentials and unrelated sentinel resources.
- [x] 2.3 The approved worker image and shared memory Workspace run on the native AX worker pool; routine enrollment supports authenticated native/preview access and standard provider injection without model Secret reads, guest keys, a second worker pool or a custom credential service.
- [x] 2.4 Repeated native start and forced unhealthy-cluster reconciliation either preserve authenticated access or expose specific drift and explicit reenrollment/requalification while retaining original Task/actor/Workspace custody. An independent Studio Task using a labeled credential works before and after enrollment/recovery, without rotation or lost default grants; restored defaults cannot inherit old qualification.

Optional hint: The retired `scripts/sandbox/ax_install.py` prototype assumed exclusive fixture ownership, replaces credential policy and selects `workload=abra-lightweight`; [inventory access](../../../packages/runtime/src/sandbox/access.ts) assumes `abra-workers`. Native AX uses `ate-workers/ax-workers`. Reuse upstream defaults and adapt application references rather than recreating the old platform layout. [Native bootstrap](https://github.com/google/ax/blob/v0.4.0-rc.2/internal/install/substrate/bootstrap.go) reapplies control-plane defaults on unhealthy recovery, including ingress identity configuration.

## 3. Provide model access inside the AX-managed installation

- [x] 3.1 A qualified API-key workload runs with LiteLLM absent, using its explicit provider/model and native AX credential injection. Real provider keys remain outside worker state and repository configuration, with no silent model or paid-provider fallback.
- [x] 3.2 The primary local setup uses the operator's ChatGPT subscription through a regular in-cluster LiteLLM Deployment/Service with private writable persistent login and proxy-key state, initially retaining the pinned 1.111.0 image/digest. Native Service discovery and validated HTTPS replace the Compose bridge, static endpoint IPs and node-network attachment; no separate paid API key is required.
- [x] 3.3 Worker model requests use a scoped proxy key injected by AX, while ChatGPT OAuth refresh and the proxy master key stay outside worker state. Actual streaming/tool use works; unapproved routes, invalid TLS identities and verifier/neighbor bypass attempts are refused without disabling TLS validation or changing provider selection.
- [x] 3.4 Token refresh, Deployment rollout, pod replacement and quiesced cluster stop/start retain the latest login state and existing scoped keys with one active proxy process/token writer, including process workers. Migration from Compose stops the previous writer before transfer; expired/revoked access produces explicit reauthentication guidance without unattended login or unsafe fallback.
- [x] 3.5 Private export/restore covers current refreshed login and virtual-key state outside the cluster. A controlled delete/recreate recovery establishes one valid gateway and fresh applicable qualification without rebinding old Task custody; missing or invalid backups require explicit new login/keys. Evidence and logs contain no credentials.

Optional hint: [the existing gateway](../../../compose.yaml) keeps ChatGPT login in a Docker volume and scoped virtual keys in PostgreSQL. [LiteLLM's storage guidance](https://docs.litellm.ai/docs/providers/chatgpt#sign-in-before-starting-the-proxy) requires writable current token state; an old seed Secret or independently refreshed copy is insufficient. The retired `scripts/sandbox/gateway/connect.py` bridge exposes the places to remove k3d validation, static Compose addressing and synthetic external EndpointSlice setup. Preserve the existing pinned LiteLLM image unless a demonstrated compatibility issue requires a separately justified update.

## 4. Preserve managed work across native administrator actions

- [x] 4.1 External AX/Studio suspend is visible and prevents new input, implicit resume and stopped-preview access; explicit eligible resume of the original Task reuses its execution, prompt and approval identities without a second model admission.
- [x] 4.2 A controlled running-tool probe survives Task suspension, native cluster stop/start and explicit Task resume with the original invocation completing exactly once. Abrupt loss remains an unavailable/uncertain state and never proves uncheckpointed continuity.
- [x] 4.3 Ordered administrator deletion, same-name replacement and whole-cluster recreation with Abra quiesced preserve retained evidence, refuse observed successor adoption and report concrete recovery. They do not blindly allocate replacement work, fabricate delivery or complete the issue. Unrelated Studio Tasks remain outside Abra's custody; concurrent destructive-admin atomicity is not claimed.
- [x] 4.4 Doctor and inventory report native pool capacity, stopped/missing cluster, denied access, version mismatch, drift and qualification readiness through bounded observations. Configured model-service failures expose safe route/reauthentication diagnostics where observable, without installing, starting, repairing, resuming, reading model secrets or admitting prompts; provider-call success remains separately tested.

Optional hint: [existing custody](../../../packages/runtime/src/sandbox/ax.ts) already refuses non-running/replaced Tasks. Exercise the controller's recovery behavior as well: a normal retry must not undo an administrator's suspension. [Upstream stop/start](https://github.com/google/ax/blob/v0.4.0-rc.2/docs/local_installer.md#optional-b-local-pause-and-fast-resume-ax-local-stop---ax-local-start) requires Task suspension first.

## 5. Verify stock Studio and the bundled platform

- [x] 5.1 Unmodified Studio on a separate local URL displays an actual enrolled Abra Task, its shared resources and logs. A native admin suspend/resume is observed by Abra, and closing Studio leaves managed work operational. Retain reproduction steps, snapshots and screenshots using the project browser-verification recipe.
- [x] 5.2 Machine-produced qualification binds actual relied-upon release, image, memory Workspace/profile, Gateway selection, principal and access/trust inputs. Positive and negative probes distinguish status-only changes, changed definitions, denied model access, native authentication, preview isolation and key rotation; failed probes grant no readiness and preserve sentinel credentials.
- [x] 5.3 Disposable acceptance uses native `ax local` lifecycle operations and private state, without k3d, an old cluster or the external Compose model gateway. It proves the direct and configured subscription access paths plus existing full/lightweight delivery, lost-reply continuity, exact-source checks/Review, preview, history and retirement journeys on bundled v1.0.0. Retain source-bound evidence, owned cleanup and no pushes to user remotes.

Optional hint: [the earlier local memory probe](../../../docs/verification/evidence/ax-qualification/memory-continuity.json) is a useful feasibility baseline, not authorization for the new installation. [Current native qualification](../../../packages/runtime/tests/extended/ax-native-qualification.test.ts) and [operations](../../../packages/runtime/tests/extended/ax-operations.test.ts) supply meaningful scenarios. Adjust expectations for v1.0.0's uncached Secret reads and less informative slow-resume failures rather than importing v1.0.1 timing claims.

## 6. Finish the supported operational story

- [x] 6.1 Current README, configuration/examples/schema, supported-API evidence and setup/start/stop/recovery/reset guidance describe native AX ownership, optional Studio, explicit enrollment, both model-access paths, gateway backup/reauthentication and accepted v1.0.0 limitations. Experimental k3d installations have a fresh-install path without automatic migration or teardown.
- [x] 6.2 Supported installer/runtime/acceptance paths have no k3d dependency, independent Substrate bootstrap, duplicate worker pool or Compose model bridge. After replacement and recovery verification, retirement targets only explicitly selected owned old cluster/gateway resources; preserve login/key volumes and backups until disposition is explicit, historical evidence and unrelated development services throughout.
- [x] 6.3 Final specs and predecessor-plan disposition agree with implemented ownership and model access. Strict OpenSpec validation, focused regression/native evidence, `pnpm check` and `pnpm test:all` pass on final source; report remaining application responsibilities and actual upstream limitations.

Plan review question: Could a simpler implementation meet every accepted scenario and still earn each checkbox? Keep platform lifecycle upstream-owned; retain only the application configuration, observations and guards needed for the scenarios.

After completion and an explicit archive request:

- Publish/archive the final deltas in a coherent order with the predecessor changes; preserve historical evidence and distinguish superseded planning from implemented work.
