# Tasks

## 1. Establish the comparison

- [ ] 1.1 Record the baseline revision, published candidate versions and central/actor/client topology; resolve each current dependency in the assessment to a supported equivalent, extra host responsibility or explicit gap for server, SDK, ACP, AHP and Pi Durable.
- [ ] 1.2 Identify a plausible deletion or operational improvement that preserves required client topology; record a proceed decision or finish qualification with a retain-server decision and explicit reasons for not pursuing the experiments.

Optional hint: [runtime-assessment.md](runtime-assessment.md) already contains the source inventory and layer comparison. Refresh version-sensitive claims; do not repeat broad architecture discovery. ACP v2 preview and Pi's source-manifest version are not evidence of installed backend support.

## 2. Qualify the embedded host

- [ ] 2.1 If the benefit gate passes, establish whether the published 2.3.0 SDK can run Abra's required plugins with persistent isolated state under the repository's Node/Effect versions; record unsupported packaging, configuration or activation as an explicit qualification result.

Optional hint: SDK [host defaults](https://github.com/anomalyco/opencode/blob/v2.3.0/packages/sdk/src/internal/host.ts) use memory storage. Current plugin registration checks the exact app version; `NativeRuntime` also discovers its own network client. An SDK import or unguarded toy tool does not exercise those requirements.

- [ ] 2.2 For a runnable candidate with a plausible benefit, retain a disposable current-server baseline for the assessment's admission, stopping, policy, form/history and shutdown cases, using deterministic provider observations and no user remotes.
- [ ] 2.3 For a runnable candidate, retain results for lost admission replies, exact-payload conflicts and failed observations across restart; show one logical input and distinguish provider retries from duplicate admissions, or identify the precise unsupported contract.
- [ ] 2.4 For a runnable candidate, retain cancel/consume and restart-while-stopping results plus allowed-role and stale/forged/escaping refusal results; prove the existing stop/capacity and enforcement guarantees or record the failed contract.
- [ ] 2.5 For a runnable candidate, retain pending form/history identities over reopen and resource shutdown results; identify the supported native attach/web/CLI and remote-actor topology or document each compatibility gap.

Optional hint: Reuse the named admission tests and native fixtures in the assessment. Persistent state must have one writer during the experiment. Keep experimental harnesses and evidence separate from production bootstrap and deployment configuration, as required by the proposal's evaluation-only scope.

## 3. Make and verify the decision

- [ ] 3.1 For candidates that pass the benefit and correctness gates, record comparable startup/admission/observation, memory and shutdown measurements, with environment and sample variation; list concrete code/process/endpoint removals and additions. Otherwise retain the stopping reason and omit unsupported performance claims.
- [ ] 3.2 Complete the decision record with evidence status per claim, separate central and worker recommendations, compatibility and migration costs, and reversal conditions; retain the current server when mandatory contracts fail or no concrete benefit is established.
- [ ] 3.3 Verify that the decision covers all five qualification cases or identifies why each unexecuted case is blocked or not pursued; validate the OpenSpec change strictly, run affected harness checks and the repository-required `pnpm check` and `pnpm test:all`, and retain sanitized commands/results and owned-resource cleanup evidence.

At task review, a simpler experiment earns each checkbox if it establishes the same result or a specific adoption-blocking gap. A failed benefit gate closes experimental steps as not pursued; a prerequisite failure closes dependent candidate cases as blocked qualification results. Neither is a passing experiment. Source-only alternatives do not require new adapters. The proposed comparison is complete with a retain-server decision.

After this change:

- Any production SDK migration, ACP engine support, AHP client integration or Pi harness replacement needs a separate reviewed proposal with its own behavioral deltas and rollout/rollback plan.
