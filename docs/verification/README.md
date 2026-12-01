# AbraCode verification recipe

For sandbox shell permissions, contained native edits and unchanged-source report acceptance, see [sandbox guard verification](sandbox-guards.md).

For retained-plan validation, issue/setup approvals, verifier pipe cleanup and named
controller ports, see [workflow contract quality](workflow-contract-quality.md).

For current wait interpretation, verifier custody, worker refusal ports and session-owned browser evidence, see [runtime contract coherence](runtime-contract-coherence.md).

For report concurrency/replay, immutable research publication, Apply preparation and finishing evidence, see [controller evidence verification](controller-evidence.md).

For the interface ownership map and cleanup results, see [sandbox contract cleanup](sandbox-contract-cleanup.md).

For the opt-in k3d deployment, worker image watch and lost-reply probe, see [local Substrate verification](sandbox-lightweight.md).

For the responsive shell, search, shared reader width and notebook handoffs, see [workspace layout verification](workspace-layout.md).

For complete worker archives, retirement gates and the one-command disposable
runner, see [durable worker history and native acceptance](worker-history.md).

For the opt-in AX backend, workload qualifications, access boundary, restore and
rollback, see [AX coding execution](ax-coding-execution.md).

## Actor acceptance

Build and publish the pinned worker template and expose the authenticated controller route following the local Substrate recipe above. Install the frozen pnpm dependencies and build the browser with `pnpm web:build`. The fixture uses disposable repositories, a recording forge, its own Abra installation and a named browser session. The gateway journeys require the provider gateway described in the Substrate recipe.

```sh
export ABRA_SANDBOX_STATE=/absolute/path/to/private/sandbox-state
export ABRA_WORKER_TEMPLATE="worker-REPLACE_WITH_DEPLOYED_DIGEST"
export ABRACODE_TEST_EVIDENCE_DIR=$(mktemp -d)
pnpm test:one packages/runtime/tests/extended/native.test.ts
```

The pinned actor transport and VCS probes run with the same environment using `pnpm test:one packages/runtime/tests/extended/actor-connection.test.ts`. They exercise same-name replacement, compare native Git patches after a location reload and release their disposable actors.

The default product journey command runs both issue policies and retains their evidence in separate subdirectories. Set `ABRACODE_TEST_JOURNEY` to select one journey.

| Journey           | Evidence                                                                                                                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sandbox-issue`   | Full OpenSpec plan rejection, baseline adoption, two controlled planning attempts and browser approval; shared writer actor, distinct Explore and Apply sessions, independent check and Review, archive, delivery and retirement |
| `sandbox-gateway` | Lightweight issue, live untracked edit, paused timestamp, resume, controller restart, one Apply assignment, immutable candidate and delivered diff                                                                               |
| `sandbox-setup`   | Isolated repository initialization, validated setup base, retained commit, browser merge approval, delivered pull request and completed setup                                                                                    |
| `sandbox-repair`  | Deliberate first-candidate Review failure, correction on the original writer, fresh check and Review actors, exact-head delivery and retained history                                                                            |

Each journey blocks the host task-checkout path. Inspect `native-engineering.json` for the result, cleanup, check and Review identities, and delivered commit. The OpenSpec journey selects the earlier Explore session in the browser during Apply. The lightweight browser journey saves screenshots and accessibility snapshots of Diff and the independent receipts. History opens from retained Git objects after actor retirement.

For a disposable installation reset, see [resetting Abra work state](actor-work-reset.md). For other browser and installation checks, see [testing strategy](../testing.md).

## Browser and installation checks

Build the frontend with `pnpm web:build` before running browser regressions. The web coherence suite exercises task navigation, retained evidence, read failures, permissions and decision bindings against a disposable HTTP fixture. The installation test starts the shipped workspace, uses real forms and reconnects to its own service after restart.

```sh
pnpm test:one packages/runtime/tests/e2e/web-coherence.test.ts
pnpm test:one packages/runtime/tests/extended/installation.test.ts
```

The native harness uses the frozen package cache, Git, the compiled `fs-ext` binding and a compatible Chromium. See [browser prerequisites](../operations.md#browser-cli). For an interactive investigation, use the project-local agent-browser CLI with a named session and retain its snapshots and screenshots outside the disposable installation.
