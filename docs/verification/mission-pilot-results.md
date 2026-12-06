# Evaluated mission pilot — experiment report

Date: 2026-12-04. Change: `pilot-evaluated-multi-repository-missions`.
This is an opt-in implementation experiment; it does not authorize production rollout.

## Decision

The pilot keeps the existing OpenCode/AX execution path, Effect/React stack and one
controller/scheduler per cell. Campaigns coordinate ordinary issue executions with
controller-owned compatibility receipts. No second engine or parallel work-status
system was added.

| Experiment                | Recommendation                                             | Reason and next decision                                                                                                                                                                                                                                         |
| ------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Evaluation corpus         | Promote as contributor verification                        | The complete native schedule, independent negative controls and honest failure accounting make correctness and recovery decisions inspectable. Keep fixed-provider and model-quality evidence separate.                                                          |
| Multi-repository campaign | Revise reliability before wider enablement                 | Staged progression, exact bases, failed-gate refusal and recovery pass. An ordinary Review acknowledgement stalled once with `STALE_OPERATION`; the identical retry passed. Isolate that liveness failure before promotion beyond the bounded opt-in experiment. |
| Mission canvas            | Revise; human-comprehension promotion remains inconclusive | Rendering and navigation can pass without proving an operator understands the mission faster or more accurately. Run the predeclared independent-operator comparison before claiming that benefit.                                                               |
| Tenant cells              | Revise operational costs before larger installations       | Three-cell isolation and failure containment pass, but each native service retains hundreds of MiB and the primary observer sample remains active. Profile longer idle/observer workloads and startup dependencies before scaling.                               |

## Retained results and exact scope

Evidence root: [mission-pilot-2026-12-04-TZOhz5](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/environment.json). Final implementation digest:
`5e42b096902e5a38bb16e64f242cc35d1e8664dbd964e9cf8116e623ce41fff3`. HEAD is `95d85bc576af270357dc96e954630231e9a98162` with the uncommitted pilot changes bound by that digest.
The [operational recipe](mission-evaluation.md) gives enable/run/inspect/disable steps.

The [native corpus](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/final/corpus/summary.json) passed all six cases:

| Case | Assertion outcome | Seconds including cleanup | Owned cleanup |
| ---- | ----------------- | ------------------------: | ------------- |
| E1   | pass              |                     11.55 | confirmed     |
| E2   | pass              |                     28.12 | confirmed     |
| E3   | pass              |                    181.40 | confirmed     |
| E4   | pass              |                     11.60 | confirmed     |
| E5   | pass              |                     48.64 | confirmed     |
| E6   | pass              |                    219.68 | confirmed     |

The [ordinary baseline](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/final/baseline/summary.json),
[incompatible SDK retry](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/final/incompatible-retry/summary.json) and
[combined recovery profile](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/final/recovery/summary.json) passed.
The bad SDK candidate itself was **rejected** by the external matrix; “pass” means
its rejection, preserved expand receipt, blocked contract and unrelated completion
were asserted. The failed snapshot has three delivered/cleaned members and one
accepted stage. A missing later check refuses admission without invalidating that
valid prefix; actual source drift still revokes clearance.

One additional [same-hash incompatible-profile attempt](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/final/incompatible/summary.json)
failed before its target scenario: ordinary API Review repeatedly reported
`STALE_OPERATION` and the member deadline expired. Cleanup was confirmed. The
same declared inputs passed on a fresh trial; the cause is not established by
that retry. This is a retained liveness failure and a reason to **revise**, not a
passing negative control or evidence of production reliability. Read-only state
samples from the retry are retained alongside it. Across these final native
attempts there are nine passing trial assertions and one failed trial, all with
confirmed cleanup. Earlier source versions and failures remain under `historical/`
and `runs/`; they are not pooled into the final comparison.

[Fixture calibration](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/final/fixture/summary.json) has four passes and E3/E6
blocked as declared; its CLI exit is 1. Its dry-run declaration exactly matches
the retained manifest. Host-side calibration never substitutes for native work.
No selected final case was silently omitted.

## Matched coordination comparison

The [matched pair](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/final-matched-pair.json) verifies identical source revision,
implementation, seed, migration goal/oracles, tools and limits before comparing
ordinary coordination with the campaign. Ordinary coordination records three
scripted stage checks and one explicit owned API default-ref move. Both routes
retain four scope approvals and separate verification, Review, delivery and
retirement; these are automated browser interactions, not observed human labor.

| Configuration                 | Observed E3 wall time |
| ----------------------------- | --------------------: |
| Ordinary issue/batch baseline |              173.57 s |
| Campaign                      |              181.40 s |

The campaign took 7.83 seconds longer (4.5%) in this one
instrumented pair. It showed no wall-time improvement. Extra coordination and
browser evidence differ between the routes, and queue/active-time components are
not fully attributable. Do not treat this as a controlled runtime regression,
statistical speedup, model comparison or estimate of human minutes saved. Tokens,
currency and human effort remain null.

## Three-cell observations

The [three-cell receipt](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/final/corpus/native-E6/three-cells.json) retains three
private native controller homes, four real Dex accounts in three groups, fourteen
foreign resource refusals, copied exact-form refusal, no foreign search content,
one-cell outage/restart with healthy peers, preview/stream revocation on account
switch, independent expiry/logout and credential sentinel checks. The qualified
campaign runs in Payments; the peers prove controller/browser isolation.

Fresh setup/start of the two peers together took 4.722
seconds with the existing warm package cache. One-second native-service samples
after the browser interactions were:

| Cell     | Service RSS after sample (MiB) | CPU as % of one core | Selected retained files (MiB) |
| -------- | -----------------------------: | -------------------: | ----------------------------: |
| Payments |                          519.3 |                23.0% |                         22.41 |
| Search   |                          488.5 |                 1.0% |                         13.26 |
| Docs     |                          449.3 |                 1.0% |                         26.29 |

The receipt records exact measured paths: controller `.abracode` plus native XDG
data roots. Traversals completed; file sizes are observed logical bytes, not an
atomic storage snapshot. The samples retain a pending scope decision and connected
observers, exclude tool/browser children, dependency/source caches and the AX
platform, and do not establish whole-system quiescence or a ten-cell capacity
estimate. The primary activity and per-service memory footprint justify profiling
before a larger installation. All-pair 2–10-manifest validation is contract
coverage, not a ten-controller load test.

## What the implementation changes

The SQLite v2 upgrade preserves existing issues, batches and request identities.
Campaign creation atomically adds a bounded 2–3-repository, 1–3-stage definition
with at most 32 ordinary members. The current Supervisor and explicit
`mission_pilot: true` are required. Disabling admission keeps history and owned
cleanup available.

The campaign checker builds a bounded composite from the exact delivered member
heads and frozen external oracle, then imports it into a fresh command-only AX
Task. It receives no model credentials. Retained intent, generation, input hash,
actor identity and command IDs support observation and restart recovery. Uncertain
custody retains capacity; it cannot justify a replacement allocation or success.

Explicit starts, returning worker turns, scheduler readiness, publication and
merge use the same stage prerequisites. The contract issue starts from the actual
delivered A1 commit. Local checks, Review, delivery, compatibility and retirement
remain separate. Preflight cannot atomically lock other repositories: the retained
postflight race shows an actual write becoming stale, followed by restoration and
fresh independent checks. It is not prevention, rollback or distributed atomicity.

The mission canvas is a lazy view inside the existing Work destination. Stable
controller/campaign/stage/receipt selectors expose exact decisions, dependencies,
source vectors and historical evidence. Reads do not submit prompts or settle
forms. The browser regressions cover draft retention, a nonzero reading position,
keyboard focus, narrow screens, stale reads and foreign selections.

The cell manifest accepts 2–10 entries and checks every pair of canonical private
paths, groups and native identities. The native demonstration uses three homes,
three group mappings and four Dex users, with one qualified campaign cell. Peer
controllers do not borrow its AX installation. This remains trusted-operator local
isolation, with no self-service hosting, billing, quotas or hostile-tenant claim.

## Method and evidence classification

One matched baseline/campaign pair uses the same literal A0/S0/C0 inputs, migration
goal and external compatibility matrix. The baseline uses ordinary issue/batch
coordination, scripted stage checks and an explicit owned default-ref move to
actual A1. The campaign uses retained membership and stage gates. Both use real
native workers, browser scope forms, independent checks/Review and local bare
remotes. Scripted browser approval is not independent human participation.

The native provider emits bounded predeclared tool calls. These runs establish
orchestration and independently asserted output, not autonomous model quality.
Tokens, currency, human minutes and unobserved queue/active-time components remain
unavailable. A single matched pair supports no statistical speedup claim.

Before each trial, the runner retains a manifest and admission marker. Immutable
terminal rows and the summary account for all selected cases. A child exit leaves
started work failed with cleanup unconfirmed and remaining trials not run; a later
cleanup receipt does not rewrite the original result. Implementation drift fails
a trial. Package metadata and the lockfile are included in the implementation hash.

The command namespace uses a tiny init to reap detached services. Failures during
native setup and cleanup remain evidence, rather than being reclassified as passes.

## Defects found during the experiment

Inspecting the independently audited failed-stage snapshot exposed a refused
later admission invalidating valid earlier acceptance. A focused regression first
reproduced six unwanted invalidations. Missing clearance now refuses the action
without erasing the valid prefix; the native retry asserts preserved expand
acceptance and the failed migration opens by default. Observed source/oracle drift
still invalidates stage evidence.

Native execution found and drove fixes for stop ownership after control-generation
revocation, preservation of the first publication fault, authenticated registered
service discovery, detached-service reaping and terminal accounting after a native
runner exits. The broader browser checks exposed competing focus-restoration
callbacks; focus now returns once on explicit inspector close and does not steal
focus from a native answer form.

The cross-cell journey also found unknown-issue history and diff reads returning
empty successes. Neither observation exposed another cell’s content, but both
were weaker resource refusals than the experiment requires. History now confirms
issue ownership before retained execution reads. Diff validates the issue outside
its ordinary content-unavailable fallback. Positive owned-resource and negative
unknown-resource regressions retain that distinction. Earlier failed trials remain
failed; later fixes and cleanup receipts do not rewrite their outcomes.

## Canvas comparison

The waiting-approval and failed-compatibility observations retain ordinary
inspector and canvas screenshots/snapshots, including 390-pixel views. Four frozen
questions ask for the goal, blocker/owner, exact next decision and delivered versus
accepted outcomes. A deterministic output audit compares the projection with the
predeclared goal and raw owned SQLite/KV storage; it imports neither the UI nor the
read-model implementation and grants no workflow authority.

| Matched observation | Ordinary inspector                                                                                                                                               | Mission canvas                                                                                                                                                 | Frozen output audit                                                                                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Waiting approval    | [Screenshot](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/final/incompatible-retry/native-E3/waiting-approval-baseline.png)     | [Screenshot](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/final/incompatible-retry/native-E3/waiting-approval-canvas.png)     | [Audit](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/final/incompatible-retry/native-E3/waiting-approval-independent-review.json)     |
| Failed migration    | [Screenshot](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/final/incompatible-retry/native-E3/failed-compatibility-baseline.png) | [Screenshot](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/final/incompatible-retry/native-E3/failed-compatibility-canvas.png) | [Audit](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/final/incompatible-retry/native-E3/failed-compatibility-independent-review.json) |

The same directories retain accessibility snapshots and 390-pixel screenshots.

Independent human participants: **0**. Participant familiarity, paired answer
correctness/times and order effects are **unmeasured**. The report therefore cannot
claim the matrix C target of 20% faster correct answers, fewer critical errors or
labor savings. Automated navigation and evidence visibility are separate passing
criteria. The next usability experiment should recruit three independent
operators, alternate the matched interfaces/snapshots and apply the 180-second
question limit and critical-error stopping rule.

## Boundaries for a follow-up

Keep campaigns bounded and opt-in until real operators can explain a failed stage
and recover it using the retained evidence. Stronger publication fencing requires
protected immutable refs or a separately designed remote coordination boundary.

Keep cells on a trusted host. The shared listener may still require all configured
controllers at startup; only post-startup failure containment is promised. Optional
memory-provider coverage is skipped when unavailable. The preview revocation test
uses an owned guest HTTP/WebSocket fixture behind the production session gateway;
it does not claim an AX browser workload was deployed in each peer.

The next product decisions are operator comprehension, broader real-model outcome
studies and stronger tenancy/deployment boundaries. They need separate evidence;
none requires changing the execution engine to finish this pilot.

## Verification and cleanup

`pnpm check` passed with zero Effect diagnostic errors/warnings. `pnpm test:all`
passed **197 files, 871 tests, three skipped**. Focused source/ownership and browser
regressions passed, including returning to Chat, exact native forms and nonzero
mission reading position. The existing two-team/controller/listener checks passed
seven tests with one skip. Strict OpenSpec validation and final document formatting
are recorded in the retained checks directory.

Required preflight/postflight source-drift journeys passed under the earlier
implementation snapshots in `historical/preflight-v2` and
`historical/postflight-v4`; they are explicitly historical native evidence, backed
by current publication/source-fault regressions. Postflight retains the real write
and its first fault until source restoration and fresh checks; it makes no atomicity
claim.

The native environment used AX v0.4.0-rc.2, Substrate v1.0.0, OpenCode 2.3.0,
Node v26.13.0 and pnpm 12.21.0. The worker image digest is in
[environment metadata](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/environment.json). All work used task-owned homes,
local remotes and a separate AX installation. No user remote was pushed and no
personal subscription/model credentials were transferred. The personal `ax-local`
installation was not restarted, deleted or enrolled.

Global task-owned environment teardown is recorded in [cleanup](/home/bart/.local/state/abracode/verification/mission-pilot-2026-12-04-TZOhz5/cleanup.json).
Retained evidence survives teardown. Historical failed records remain immutable;
a later cleanup receipt does not turn them into successful trials.
