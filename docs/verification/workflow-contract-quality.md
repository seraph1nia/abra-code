# Workflow contract quality

Change: [fix-and-simplify-runtime-workflow-contracts](../../openspec/changes/fix-and-simplify-runtime-workflow-contracts/proposal.md).
Baseline source: `630376a76864dc466dd4200e2f1b84bfe5efa501`.
The audit baseline passed 675 tests with two skipped despite the five reproduced failures.

## Owner and caller changes

| Concern              | Before                                                                                                                   | Current owner and callers                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Planning boundary    | Controller Git inspected artifact directories in its bare repository; actor transfer separately checked paths and modes. | `Git.planningDelta` uses `agents/plan-transfer.assertPlanDelta` on retained objects. Both old/new modes, assigned change and protected components are checked. Capture permits metadata; metadata-denying transfer callers retain their default. OpenSpec and planning bindings still enforce the captured schema.                                                                            |
| Planning source      | Each new observation duplicated one tree as index/candidate, pinned both and validated the same comparison twice.        | New `PlanningSource` has `tree` and one `/content` pin. The read seam preserves historical index/candidate objects, fingerprints and both pin names. Equal historical trees validate once after checking both pins; unequal trees validate both original comparisons. Missing/conflicting pins are refused without recapture.                                                                 |
| Planning completion  | An unused `planned()` writer was separate from the phase transition; attempts stayed `planning`.                         | `PlanningBaselines.completionPatch` checks resolved admissions and the expected attempt/tree/schema. `ExecutionTransitions.move` includes completion and plan approval in one owned record commit. A second editorial replan preserves earlier attempt history.                                                                                                                               |
| Adoption identity    | Native forms hashed canonical JSON; observation hashed insertion-ordered JSON.                                           | `finishingTargetFingerprint` owns the canonical hash used by request, collection and observation. Browser matching preserves the issued metadata and rejects changed targets.                                                                                                                                                                                                                 |
| Approval ownership   | Observation scanned issue executions; reservation selected only an issue key.                                            | `checkpointClaim` reads issue/setup records and refuses duplicate claims. Typed owners carry issue or repository, execution and generation. Browser bindings retain owner/generation; `Authorizations.reserveResponse` reserves on that exact aggregate. Legacy issue requests remain supported. Setup never creates an issue claim.                                                          |
| Verifier command     | `close` controlled the execution deadline; errors fabricated completed failures with `mutated:false`.                    | Leader `exit` stops the execution clock and kills the owned group. No live group member/thread and closed output pipes must both be confirmed within a one-second cleanup deadline. Failure preserves the request without a result. Serialized admission scans earlier commands, preventing another index or replay after restart. `VerifierCustody` continues owning exact actor retirement. |
| Phase evidence       | Operational `Execution` erased storage's required fields; evidence projections also admitted explicit undefined values.  | Lifecycle reads use `ExecutionRecordSchema`'s phase union, including required object repositories. Shared storage evidence schemas use required inner fields. `ExecutionDraft` names in-memory write candidates; storage validates them before returning lifecycle snapshots. Archive commands require verified evidence.                                                                     |
| Controller interface | 32 flat method names forwarded named ports, including query, lead and report wrappers.                                   | Native tools, web gateway, scheduler, monitor and fixtures use `admission`, `execution`, `publication`, `verification`, `attention`, `contexts`, `leads`, `reports`, `queries` and existing domain ports. The migration changed 177 call sites across 28 files; worker report reads also moved into `queries`.                                                                                |

The controller retains actual coordination: surface saves bind through the configured
reader, visual report generation selects that surface path when needed, supervision
scans leads before attention, and closure releases memory, inbox and execution resources.
`answerSelection` is the composed function reference. There is no replacement flat
facade, untyped service registry or expanded native proxy.

Preparation and stopped/recovery snapshots may legitimately lack evidence for a later
phase. They cannot be passed directly to evidence-consuming commands. Draft writes and
explicit field-removal patches remain partial until storage validates their resulting
phase. Type presence never substitutes for fresh schema/content checks, human authority,
operation/generation ownership, publication identity or retirement receipts.

## Verification

The regression files are `planning-objects`, `planning-baselines`, `web-checkpoints`,
`sandbox-check` and `verifier-custody`. They exercise bare Git approval, historical pins,
atomic interrupted checkpoints, editorial replanning, canonical producer-to-browser
identity, issue/setup response conflicts and acknowledgement loss, real subprocess
cleanup, restart refusal and exact actor custody while the writer is paused.
`phase-evidence` compiles through the real storage read/archive command interfaces and
checks that invalid phase writes cause no storage effects. Existing finishing, Apply
preparation, native contract, report dispatch and monitor tests cover their consumers.

Routine final logs are `/tmp/abra-workflow-quality-check-final.log` and
`/tmp/abra-workflow-quality-tests-final-pass.log`. Native evidence is retained separately under
`/tmp/abra-workflow-quality-native11-20261130`; its `summary.json`, `worker.json`, source
manifest, per-case receipts/screenshots and cleanup records determine what was proved.
The `verifier-final` and `setup-final` directories contain additional journeys using
that same run's image digest and template.
All three selected native cases passed on image
`sha256:348afdd5b9a5f60a18772a2bc0cc6affd06fdb1415316a2c0a388d0484200ba6`.
The full issue journey rejected the initial plan, answered baseline adoption,
completed two controlled planning attempts, approved the final plan through the
browser, and completed Apply, independent checks/Review, archive, delivery and
retirement. Its final evidence records `planning_proof: approved`; the first
attempt remains `planned` and the authorized second attempt advanced to `applying`.
The setup case completed browser merge approval. The verifier case confirmed
inherited-pipe success and exact retirement after interrupted/lost-ack custody.
`cleanup.json` confirms the cluster, volume, image tag, children, forwards and
private state were removed with no cleanup errors.
Native tests use disposable remotes, installation, image and cluster. The existing
provider profile is copied without modification. No operator installation is restarted.

The actor Explore, Apply and Review sessions use the copied gateway provider profile.
The central independent proposal reader uses the native harness's deterministic
loopback provider, registered under the captured Review model identity. It checks the
isolated reader context and zero-tool policy and returns the fixture's parser scope.
This proves the native review/approval route and ownership, not model judgment quality.
Earlier failed or interrupted fixture runs are retained separately; their partial results do
not count as successful aggregate acceptance. Each has an owned-resource cleanup receipt.
The eighth run isolated a refused planning capture after a relative screenshot
filename created a repository-root PNG; the strict OpenSpec snapshot still validated.
The journey now follows the installed CLI's `--screenshot-dir` behavior, reads the
returned absolute path and checks that read against the exact retained screenshot.
The approval helper scopes its snapshot and click reference to the exact native
form ID, including when a disabled historical plan form is still displayed.

The first native run reproduced orphan zombies keeping `kill(0)` positive after
leader/pipe completion. A local isolated PID-namespace regression reproduces this
without Substrate. Linux cleanup now checks every remaining group member and its
threads, treating only terminated zombie/dead tasks as stopped; an unreadable or
live task still prevents confirmation. Escaped live pipes and failed signals retain
uncertainty. This uses the existing process group, with actor retirement still the
final containment owner. The first run's cleanup receipt confirms all its resources
were removed; its failed result is retained separately and is not acceptance proof.

Final routine verification passed `pnpm check` and `pnpm test:all`: 156 files,
691 tests passed and two skipped. Strict OpenSpec change validation passed.
Focused core verification passed 112 files / 475 tests. Approval and planning
compatibility fixtures persist JSON to disk and reopen their record adapters;
duplicate ownership introduced during native answer collection is refused before
an authorization commit. Claim revalidation and reservation/collection commits
share short coordination sections, with Git and native form calls outside them.
