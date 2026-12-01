# Tasks

## 1. Qualify the AX runtime

- [x] 1.1 Reproduce the direct Substrate baseline and bring up a disposable AX installation. Record matching AX CLI/server/runner revisions, image digests, Substrate version, snapshot configuration, cluster privileges, storage and capacity. Confirm a fresh controller can reconnect with its routine identity after restart. Keep setup reproducible without changing any shared cluster.
- [x] 1.2 Run the pinned worker plugin under AX. Demonstrate authenticated OpenCode RPC, mailbox binding, correct role inventory and import of a local-only commit. Separate runner readiness on port 80, native control and preview traffic. Show a clean candidate excludes runner markers, session data and credentials.
- [x] 1.3 Run identical lost-reply and mid-turn pause cases on both backends. Pause inside a controlled tool call with an independently counted dispatch and a process-local continuity witness. After controller restart and explicit resume, require that the original invocation finishes, the same native prompt is admitted once and only one candidate results.
- [x] 1.4 Record which profiles qualify for each workload. If the stock AX profile fails the writer case, repeat against an AX-compatible memory template with the required runner available. Record command-only outcomes separately. Withhold writer-dependent rollout and keep its acceptance tasks open if neither profile passes.

  Optional hint: The [runner contract](https://github.com/google/ax/blob/v0.4.0-rc.2/docs/runner.md) describes process shutdown and durable files. [Abra’s worker image](../../../../scripts/sandbox/worker/Dockerfile) currently gives OpenCode port 80. The [AX installation matrix](https://github.com/google/ax/blob/v0.4.0-rc.2/docs/installation.md) explains why the tested version pair matters.

## 2. Select the backend and recover the original resource

- [x] 2.1 Make AX selectable through project coding configuration, its schema, examples and normal reconciliation. Verify validation is side-effect-free, reports reserved-port and profile errors, and distinguishes invalid settings from unavailable capacity or credentials.
- [x] 2.2 Recover recorded backend, installation, atespace, Task and actor identities after restart for writer, Review, setup and verifier custody. Read older direct and local executions, including their historical reports, without retargeting them.
- [x] 2.3 Exercise the pinned AX lifecycle API through the existing execution and observation interfaces. Cover concurrent calls, a lost create reply, a failure between actor creation and Task receipt, an empty or changed UID, and a delayed result from an earlier generation. Recover only the proven original operation; otherwise retain custody and expose uncertainty.
- [x] 2.4 Demonstrate correct inventory and bounded waits for suspended, queued, initializing, ready, crashed, deleting and unreachable resources. AX readiness alone must never admit a prompt or release a capacity reservation.

  Optional hint: [Sandbox composition](../../../../packages/runtime/src/sandbox/services.ts) identifies the setup, verifier, writer and observation paths. [Storage contracts](../../../../packages/runtime/src/storage/contracts.ts) include several distinct retained actor receipts. The [AX API](https://github.com/google/ax/blob/v0.4.0-rc.2/pkg/apis/v1alpha1/ax.proto) lists the available lifecycle calls.

## 3. Carry source and evidence through all roles

- [x] 3.1 Prepare a reusable, versioned AX Workspace and prove two Tasks start with independent writable checkouts. Preserve pinned role configuration and repository-specific setup ordering. A changed image, environment or Workspace revision affects only newly assigned resources.
- [x] 3.2 Complete project setup and command-only verification on disposable Tasks. Import the exact submitted revision, recover interruption around command receipt and cleanup, preserve uncertain outcomes, and show zero native model admissions.
- [x] 3.3 Complete a lightweight Apply and a full Explore-to-Apply handoff on a qualified AX writer. Verify distinct session and prompt IDs, one checkout, retained planning evidence and a single accepted candidate after a lost submission reply.
- [x] 3.4 Deliver the same independently checked and reviewed head through Abra’s existing gates. Exercise a repair on the original writer, a new check and independent Review on fresh Tasks, OpenSpec archive, and rejection of stale heads or receipts.

## 4. Qualify network and interactive access

- [x] 4.1 Demonstrate role-specific AX Gateway egress, including an allowed model request through the selected OpenCode provider and a verifier with no model access. Record whether AX Model supplies any required worker configuration on this pin. Prove credential rotation and effective withdrawal on a running Task. Check manifests, logs, prompts, app traffic and browser responses for exposed secrets.
- [x] 4.2 Demonstrate isolated HTTP and WebSocket previews for four same-port writers. Race a connection against pause, handoff and replacement. Confirm revoked connections drain, old URLs cannot wake a stopped actor or reach its replacement, and unrelated previews continue.
- [x] 4.3 Exercise operator debug attachment separately from preview and native control. Record its authorization, audience and revocation behavior. Keep the feature disabled wherever a user can retain input or attach to a successor after handoff.
- [x] 4.4 Verify who can create, replace, address and delete resources in the pilot atespace, including access from a neighboring principal or worker. Demonstrate stale-request refusal under the supported trust model. Keep shared-space operation unavailable wherever incarnation binding cannot be enforced.

  Optional hint: The [Gateway API](https://github.com/google/ax/blob/v0.4.0-rc.2/pkg/apis/v1alpha1/gateway.proto) copies policy at creation. [AX networking](https://github.com/google/ax/blob/v0.4.0-rc.2/docs/networking.md) and [existing ingress evidence](../../../../docs/supported-apis.md#substrate-application-previews-v101) explain why checking a name before routing is insufficient on a shared installation.

## 5. Retire safely and surface failures

- [x] 5.1 Exercise stop, drain, archive and deletion across controller and AX-server restart. Verify complete history for earlier and current sessions before deletion, recovery of a missing page, safe handling of a lost delete reply and survival of shared Workspace, Gateway and profile resources.
- [x] 5.2 Verify the inspector serves exact retained diff, history, reports and delivery receipts after retirement without waking a Task. Give the operator a distinct next action for capacity waits, failed Workspace setup, revoked credentials, identity drift, uncertain command results and incomplete archives.
- [x] 5.3 Document installation, upgrades, AX PostgreSQL and snapshot recovery, identity renewal, inspection and teardown. Rehearse restoration in a disposable environment. If AX and Abra records disagree after restore, prove the controller preserves the affected resource and refuses unsafe retries.

## 6. Compare, cut over and roll back

- [x] 6.1 Extend the native acceptance entry point to run both backends on the same fixtures, including lost replies, pause/restart, exact-head delivery, four live previews, archive and cleanup. Retain sanitized reproduction commands, identities, dispatch counts, head receipts, browser evidence and a final resource inventory. Use disposable remotes exclusively.
- [x] 6.2 Rehearse one-project opt-in, mixed historical backends, restart, and rollback for new admissions. Show each live execution drains on its captured backend and another project retains its configuration. Demonstrate which direct infrastructure can be retired after drain while keeping old evidence readable and the rollback backend available.
- [x] 6.3 Compare the actual provisioning, attachment, credential and recovery responsibilities, including custom template maintenance, additional services, cold/warm startup and operator steps. Record the adoption decision, remaining limitations and the evidence for each qualified workload. Broader rollout requires parity and a named responsibility removed.
- [x] 6.4 Run focused configuration, custody, recovery and browser regressions, strict OpenSpec validation, then the required final `pnpm check` and `pnpm test:all`. Record native acceptance separately from unit and simulated coverage.

Plan review question: Can a simpler implementation pass every listed scenario? Prefer the stock runner, existing lifecycle and evidence owners, and an isolated pilot wherever they meet those tests.

After acceptance, expand to further projects only through operator opt-in. Decommission an installation only after all resource owners have drained and the agreed rollback path remains available.
