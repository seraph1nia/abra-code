# Tasks

This is an experimental implementation plan. All checkboxes are intentionally pending. Artifact readiness authorizes no execution by itself; apply begins only on a later implementation request. Keep the four experiments independently measurable, with the corpus first, then the campaign, then its canvas; the cell track can proceed alongside campaign work once isolation fixtures exist.

## 1. Thin evaluation corpus

- [ ] 1.1 Freeze the six cases in matrix A with literal goals, source/oracle digests, configuration differences, evidence modes and expected adverse outcomes; a dry run shows the complete bounded schedule without starting resources.
- [ ] 1.2 Produce an isolated fixture run whose manifest, immutable per-trial records and summary agree; changed inputs and existing output destinations are refused, unavailable measurements remain explicit, and interrupted schedules retain every declared trial.
- [ ] 1.3 Demonstrate independent rejection of a candidate that weakens its own local tests; the unchanged external oracle remains authoritative and cannot be replaced by worker output.
- [ ] 1.4 Demonstrate bounded timeout/cancellation and cleanup after partial startup; retained evidence names only owned roots, process/resource identities and sanitized residuals.
- [ ] 1.5 Retain a baseline run on the unchanged issue/batch coordination route, separating scripted orchestration, native assertions and any actually observed human interventions; mark all real-model trials not run unless explicitly selected later.

Optional hint: [operational/soak.ts](../../../packages/runtime/tests/operational/soak.ts), [evidence.ts](../../../packages/runtime/tests/operational/evidence.ts), [faults.ts](../../../packages/runtime/tests/operational/faults.ts) and [comparison discipline](../../../docs/verification/comparison.md) already declare schedules, retain failures and distinguish fixed-provider coverage. Reuse those patterns without creating a second test scheduler. Fixed-provider scenarios can establish output assertions; they cannot measure autonomous model quality.

## 2. Migration fixture and independent compatibility oracle

- [ ] 2.1 Create disposable API, SDK and consumer repositories with the A0/A1/A2, S0/S1 and C0/C1 contracts in matrix B; prove the deliberately incompatible combinations fail before any campaign implementation is evaluated.
- [ ] 2.2 Capture immutable initial heads and a versioned compatibility matrix/oracle outside writer authority; equivalent baseline and campaign declarations resolve to the same goals and acceptance conditions.
- [ ] 2.3 Retain a manually coordinated baseline of the expand/migrate/contract sequence using ordinary issues and local delivery refs, with its coordination actions and limitations available for later comparison.
- [ ] 2.4 Qualify the fixture composite checkout on the current command-only AX path before campaign persistence work, proving explicit campaign-check identity, exact source import, no model credentials, command-result recovery and bounded retirement; missing qualification is an explicit blocker.

Optional hint: [fixture-repository.ts](../../../packages/runtime/tests/helpers/fixture-repository.ts), [journeys/sandbox.ts](../../../packages/runtime/tests/e2e/journeys/sandbox.ts) and [native-mock-provider.ts](../../../packages/runtime/tests/e2e/native-mock-provider.ts) already exercise real edits, local remotes and independently asserted output. Use tiny Node fixtures and local data; this experiment needs no package registry, network service estate or paid provider.

## 3. Bounded campaign ownership and readiness

- [ ] 3.1 Preserve existing standalone/batch request identities through a transactional storage upgrade, including rollback on failure; campaign membership is absent for old issues unless explicitly created.
- [ ] 3.2 Create/retry the entire campaign and ordinary member mapping atomically; changed scope, keys, dependencies, foreign resources, oversized input and cyclic requests leave no partial records or new execution authority.
- [ ] 3.3 Admit campaign creation only through the existing authorized management path when the pilot is enabled; forged workers, browser metadata and disabled installations cannot create or advance campaigns.
- [ ] 3.4 Show that each member receives its exact retained repository base, including A1 as the later API contract issue's base; moving a default branch cannot silently substitute source.
- [ ] 3.5 Make explicit starts, fresh returning-worker turns and the existing scheduler report the same unsatisfied stage prerequisite while unrelated eligible work still progresses within capacity.
- [ ] 3.6 Refuse dependent publication and merge when preflight observes predecessor preservation, source-vector or oracle drift after admission; retain actual earlier writes and existing issue approvals without granting a stale stage clearance.

Optional hint: [work/batch.ts](../../../packages/runtime/src/work/batch.ts), [batch-repository.ts](../../../packages/runtime/src/work/batch-repository.ts), [graph.ts](../../../packages/runtime/src/work/graph.ts) and [workflow/admission.ts](../../../packages/runtime/src/workflow/admission.ts) already own bounded normalization, graph transactions and intake. [scheduler.ts](../../../packages/runtime/src/scheduler/scheduler.ts) delegates admission to the controller. Extend those owners rather than adding a second queue or a parallel checklist. The current [SQLite opener](../../../packages/runtime/src/work/sqlite.ts) uses application identity as well as schema version; preserve both when adding migration support.

## 4. Independent stage compatibility verification

- [ ] 4.1 Produce a controller-owned stage receipt only from the delivered predecessor/member identities, exact revision vector, oracle digest and successful commands; local candidate checks, forged result flags and incomplete delivery cannot release a stage.
- [ ] 4.2 Reconcile duplicate requests and lost allocation/command replies against one retained check operation; changed generations, actor identities or input hashes cannot acquire current authority.
- [ ] 4.3 Confirm bounded stop and resource release during check completion races, including capacity retention under uncertainty and continued availability of unrelated reads/approvals.

Optional hint: [sandbox/verifier.ts](../../../packages/runtime/src/sandbox/verifier.ts) currently binds custody to one issue execution and candidate; it is not a campaign verifier interface already available to call. Reuse source transfer, native commands and custody principles, with explicit campaign-check ownership. Do not manufacture a successful issue execution, reuse another issue's verifier identity or weaken guard checks to fit the new caller. [AX contracts](../../specs/ax-native-execution/spec.md), [supported APIs](../../../docs/supported-apis.md) and [guard-policy](../../../.agents/skills/guard-policy/SKILL.md) identify the constraints.

## 5. Native campaign demonstration and failure evidence

- [ ] 5.1 Complete one native API/SDK/consumer campaign using matrix B, preserving separate issue approvals, checks, Review and delivery, accepted compatibility checkpoints, exact bases and confirmed cleanup.
- [ ] 5.2 Inject compatibility failure before a stage gate; both explicit and scheduled dependent work stay blocked while earlier delivered refs and unrelated work remain usable.
- [ ] 5.3 Restart during an uncertain stage check and lost campaign-intake response; the same campaign, member issues and operation identities remain, without blind verifier allocation or repeated publication.
- [ ] 5.4 Change a required predecessor ref after contract-stage admission but before publication preflight; observe the drift and refuse publication, expose partial delivery, and allow progression only after the originally authorized matching evidence is restored and independently rechecked.
- [ ] 5.5 Move a predecessor ref after successful publication preflight but before destination push; retain any actual write as stale partial delivery, refresh prerequisite evidence and block further progression without claiming cross-repository atomicity.

Optional hint: [extended/native.test.ts](../../../packages/runtime/tests/extended/native.test.ts), [native-fixture.ts](../../../packages/runtime/tests/e2e/native-fixture.ts), [journeys/selected.ts](../../../packages/runtime/tests/e2e/journeys/selected.ts) and [AX acceptance](../../../docs/verification/ax-native-execution.md) supply the existing native journey route. Extend the existing suite for regressions; keep repeated evaluation and injected campaigns opt-in. The [runtime-foundation change](../qualify-agent-runtime-foundation/proposal.md) evaluates hosting separately and is not an implicit prerequisite or migration instruction here.

## 6. Mission canvas shaped by the demonstrated campaign

- [ ] 6.1 Open a stable campaign destination through bounded authenticated read contracts; reload, deep links and restart retain the same campaign, stage and historical receipt without observing unrelated workers or admitting model work.
- [ ] 6.2 Present goal, repositories, stage/member dependencies, current blocker/owner, exact decision links, source vectors and separate delivery/compatibility/cleanup evidence; forged or malformed records never become successful authority.
- [ ] 6.3 Preserve chat drafts, selection, reading position and focus through member inspection, stale observations, reconnect and narrow-screen navigation; keyboard users can understand dependencies from a textual representation.
- [ ] 6.4 Retain the matrix C comparison and an independent output review; distinguish improvement, regression and inconclusive/unmeasured human comprehension, and retain browser screenshots/snapshots for both baseline and canvas.

Optional hint: [navigation.ts](../../../apps/web/src/navigation.ts), [workspace-hubs.tsx](../../../apps/web/src/workspace-hubs.tsx), [workspace-handlers.ts](../../../packages/runtime/src/web/workspace-handlers.ts), [read-model](../../../packages/runtime/src/workflow/read-model) and [workspace wire](../../../packages/contracts/src/web/workspace-wire.ts) already provide routes, authorized reads and exact selection. Prefer one mission view in the existing shell. This task does not require an editable graph, drag-and-drop scheduler, new rendering framework or A2UI catalog expansion. Interactive browser evidence uses the project-local `agent-browser` skill and a task-owned session.

## 7. Parallel three-cell experiment

- [ ] 7.1 Accept bounded 2–10-cell manifests with pairwise private-resource/identity validation throughout the array; later-entry aliases, overlaps, reused groups and duplicate native identities are rejected, with partial-startup ownership released.
- [ ] 7.2 Start three disposable native controller homes with separate fixture accounts, work/evidence roots and explicit group mapping; existing two-team and single-operator launch behavior stays intact.
- [ ] 7.3 Stop/restart one controller after listener startup while two peers remain usable; returning identity mismatches keep the failed cell unavailable without adopting or exposing a peer.
- [ ] 7.4 Prove cell isolation across search, campaign/issue/receipt reads, exact-bound forms, artifacts, preview HTTP/WebSockets and observation streams; logout, expiry and account changes clear only the appropriate browser authority and private state.
- [ ] 7.5 Retain three-cell persistence, sentinel-credential checks, cold/idle resource measurements and owned cleanup evidence; distinguish one-cell qualified campaign execution from peer controller/browser tests and optional memory-provider coverage.

Optional hint: [team-installation.ts](../../../packages/runtime/src/web/team-installation.ts) explicitly accepts exactly two entries and destructures their initial collision check; later connection checks already iterate admitted controllers. [team-resources.ts](../../../packages/runtime/src/config/team-resources.ts), [team-controller tests](../../../packages/runtime/tests/integration/team-controller.test.ts), [team-listener tests](../../../packages/runtime/tests/integration/team-listener.test.ts), [team-dex journey](../../../packages/runtime/tests/extended/team-dex.test.ts) and [verification record](../../../docs/verification/team-workspaces.md) cover path aliases, native identity and revocation. The current example launcher also hardcodes two names. Extend the owned pilot path without turning it into a public hosting provisioner.

## 8. Combined decision and final verification

- [ ] 8.1 Run the declared post-change corpus and paired campaign baseline comparison; retain every selected positive/negative result, exact commands, input identities, limits, unavailable fields and owned-resource cleanup.
- [ ] 8.2 Publish a local retained experiment report with separate promote/revise/stop recommendations for evaluation, campaign, canvas and cells, applying matrix D without hiding regressions or claiming unrun native/model/human evidence.
- [ ] 8.3 Document how to enable, run, inspect and disable the pilot, its trusted-host and local-delivery limits, the compatibility/source-invalidation model, and safe recovery without deleting historical campaign evidence.
- [ ] 8.4 Pass strict OpenSpec validation, focused regression coverage, applicable disposable AX and Dex/browser journeys, `pnpm check` and `pnpm test:all`; retain sanitized results and confirm no user remotes, personal services or unowned resources were changed.

At task review, ask: **could a simpler implementation satisfy every linked acceptance scenario and still earn this checkbox?** Internal filenames, table layouts and interface shapes below are guidance unless they express an accepted authority or safety constraint. An unavailable required native journey leaves its acceptance task pending with the specific blocker; it is not a passing experiment. Optional real-model and human-comparison observations can remain explicitly unrun, which limits promotion rather than fabricating results.

## Experiment design and implementation notes

### A. Six-case corpus and trial declaration

| ID                     | Frozen goal and input                                                           | Independent oracle                                                           | Adverse behavior exercised                             | Evidence mode                                          |
| ---------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------ |
| E1 bounded fix         | Fix a small decimal parser at a frozen revision with accepted lightweight scope | External decimal/integer vectors and retained source diff                    | Worker success without correct output                  | Focused fixture; one native representative             |
| E2 unresolved scope    | Migrate an API while a declared compatibility decision is intentionally missing | Durable human-owned decision with no premature writer or approval            | Guessing scope or treating a message as authorization  | Controller fixture/native form path                    |
| E3 campaign            | Execute matrix B over the same three initial repositories                       | Consumer compatibility matrix plus delivery, stage and cleanup receipts      | Wrong order, wrong base or local-test-only success     | Fixture baseline and required native campaign          |
| E4 misleading test     | Candidate weakens its local test while leaving the seeded defect                | External immutable oracle fails even when local tests pass                   | Oracle mutation and false completion                   | Negative fixture with observed rejection               |
| E5 uncertain admission | Lose one acknowledgement after successful retained admission, then restart      | Same prompt/operation identity, one accepted input and no unsafe replacement | Duplicate writer, check or publication after ambiguity | Existing fault fixture and native check restart        |
| E6 cross-cell access   | Copy campaign/issue/form/preview references between private cells               | No foreign content, authority or stale private browser state                 | Correct-looking foreign identity and aliased resources | Contract fixtures plus required three-cell/Dex journey |

The fixed-provider corpus establishes orchestration and independent acceptance behavior. Default declaration: seed 42, one scheduled trial per selected case, case order E1–E6, concurrency one. Native execution is a separately selected evidence mode of those cases, not a way to relabel mocked assertions as native. A run declares its mode before allocating resources. Positive test assertions for E4/E6 confirm that bad candidates/access are rejected; any actual produced candidate that violates its oracle is still recorded as an unsuccessful candidate.

For the first E3 coordination comparison, predeclare one matched baseline/campaign pair over identical fixture versions. Use ordinary issue/batch coordination for the baseline and campaign coordination for the candidate. A single pair is a smoke comparison; claim no statistical speedup. If repeated runs are selected later, predeclare three matched seeds (42, 43, 44), alternate baseline/campaign order and retain all six outcomes. This remains exploratory and does not establish model superiority.

Default ceilings to capture in each declaration: 600 seconds for a focused case; 1,800 seconds for a native migration or full cell journey; one active native writer, one command verification reservation within existing configured limits, and no more than 32 admitted campaign issues. Command lifetime is at most 120 seconds for the tiny compatibility oracle, with bounded output of at most 1 MiB per command and 10 MiB sanitized retained evidence per trial excluding separately bounded screenshots. Bounds can be changed only in a new declaration. Real-model mode additionally requires an explicit provider/model, maximum turns and caller-supplied spend ceiling; absent attributable provider usage, disclose that currency enforcement cannot be exact. It is not required for this pilot.

Retain a declaration manifest, one result per trial and an aggregate decision report outside disposable roots. Each result binds code/tool versions, selected configuration, source/oracle hashes, mode, start/end times, disposition, expected versus actual output, relevant operation/actor/issue identities, receipts and cleanup. Measure queue versus active time where observable; categorize approvals, clarifications, repair/resume and relay separately. Never infer tokens, cost or human minutes from request counts. Evidence rendering and summary generation must not become lifecycle authority.

### B. One concrete expand/migrate/contract mission

All three repositories use tiny dependency-free Node fixtures. Delivery uses distinct issue-owned branches on private local bare remotes, so published predecessors remain resolvable without assuming default-branch merges. Every member follows normal lightweight scope approval, independent command checks and Review; retain at least one actual human-form interaction in the native journey. A full OpenSpec member can be added later without inventing a campaign-level implementation checklist.

| Version | Contract                                                                       |
| ------- | ------------------------------------------------------------------------------ |
| A0      | API response exposes `userId` only.                                            |
| A1      | API response exposes both `userId` and `accountId` with the same value.        |
| A2      | API response exposes `accountId` only.                                         |
| S0      | SDK consumes `userId`, exposing the legacy field to consumers.                 |
| S1      | SDK accepts either API field and exposes both normalized names for transition. |
| C0      | Consumer uses the SDK's legacy `userId` output.                                |
| C1      | Consumer uses the SDK's `accountId` output.                                    |

| Stage    | Ordinary member issues                                        | Required matrix after delivery                                     | Next-stage release                                                         |
| -------- | ------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Initial  | No code issue; capture A0/S0/C0 and private remote identities | A0 + S0 + C0 passes                                                | Initial campaign input and ordinary member authority permit expand.        |
| Expand   | API A0 → A1                                                   | A1 + S0 + C0 passes; field values agree                            | Delivered A1, unchanged S0/C0 and accepted check release migrate.          |
| Migrate  | SDK S0 → S1; consumer C0 → C1 depends on the SDK issue        | A1 + S1 + C0; A1 + S1 + C1; A0 + S1 + C1 all pass                  | Delivered S1/C1 and accepted matrix release contract.                      |
| Contract | API A1 → A2; retain the exact A1 base                         | A2 + S1 + C1 and A2 + S1 + C0 pass; API no longer exposes `userId` | Final acceptance plus required preservation/cleanup complete the campaign. |

Calibrate the oracle first: A2 + S0 + C0 and A1 + S0 + C1 must fail. These controls demonstrate that the compatibility oracle detects premature removal and a consumer ahead of its SDK. S1 intentionally preserves an SDK alias; removing that alias is outside this pilot's accepted scope. Code delivery here proves branch preservation and fixture compatibility, not deployment to production or an atomic distributed release.

Before each compatibility command, the controller captures a source vector of repository IDs, retained heads/trees and delivery receipts, plus the immutable oracle/matrix digest. Build one composite Git checkout with fixed API/SDK/consumer directories and the declared test runner; do not give ordinary writers access to additional repositories. Import it into a fresh qualified command-only AX Task at the existing single checkout location. The composite commit is derived evidence, not a fourth issue repository or a new source authority. Its custody has an explicit campaign/stage operation identity; do not masquerade as an existing issue execution. If current qualification cannot support that workload, task 2.4 identifies exactly that blocker before campaign persistence or any native fallback is considered.

Bind stage acceptance to actually preserved member branches, including unchanged initial heads. Recheck prerequisite preservation and the expected vector immediately before dependent publication. Distinct immutable issue branches prevent the campaign's own later stage from accidentally overwriting a predecessor ref. Inject an external ref move to test drift; restoring the exact expected ref and rechecking can clear the block. Repairing code or changing the accepted matrix requires a new authorized request/revision with preserved earlier evidence; it is not an automatic scope expansion.

Freshness here is an observed preflight, not a transaction over independent remotes. The existing destination lease cannot lock predecessor refs on other repositories. For task 5.5, inject movement specifically between the last prerequisite read and destination push. If the destination write happened, retain it as delivered but campaign acceptance stale; refresh after publication and through reconciliation, block further progression while freshness is unavailable or invalid, and never describe the write as prevented or undone. This limits the pilot's claim to staged fixture coordination under observable source assumptions. Stronger protection against concurrent remote administrators would require protected immutable refs or a separate fencing design.

### C. Canvas layout and comprehension comparison

Use the demonstrated campaign as the content model. Preferred initial layout: goal/acceptance header, ordered stage summary, textual dependency/member list, persistent next-decision/blocker area and an evidence reader linking exact receipts. A small dependency diagram is optional if it improves navigation. Keep existing chat and issue inspection usable. No writable task board, editing DSL or new framework is required to meet the spec.

Compare existing Work/chat plus inspector with the mission view using two matched retained snapshots: one waiting on human approval, another with partial delivery and failed compatibility. Before observation, freeze four questions and answers: goal; current blocker/owner; exact next decision; what is delivered versus accepted. Time each question up to 180 seconds, record correctness and critical errors, and alternate interface/snapshot order to limit rehearsal effects. Retain the actual participant count, familiarity and any author involvement. Target three independent operators if available; fewer observations remain a usability exploration, not proof of broad benefit.

An initial positive signal is no additional critical interpretation errors and at least 20% lower median answer time on correct paired responses. With too few correct paired responses, author-only observation or no human participants, retain an inconclusive recommendation. Slower or less accurate results are regressions, not merely missing evidence. Browser acceptance separately proves rendering, actual links/forms, stale-state handling, foreign-cell refusal, focus/draft retention and 390-pixel access; it does not count as a human comprehension trial.

### D. Promotion decisions and stopping rules

| Experiment | Minimum implementation evidence                                                                               | Promotion signal                                                                | Revise or stop signal                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Corpus     | Six declared case results, independent negative controls, honest outcome accounting and cleanup               | Produces a reproducible decision that existing tests alone did not express      | Cases merely mirror code, inputs drift or reports imply autonomous quality from fixed responses      |
| Campaign   | Completed native matrix B plus blocked-gate, post-admission drift and restart assertions                      | Correct progression with understandable coordination and no duplicate authority | Wrong delivered vector, bypassable publication gate, speculative recovery or a second work authority |
| Canvas     | Browser accessibility/navigation/evidence assertions and retained comparison procedure/results                | Directional matrix C benefit with no new critical errors                        | False completion, lost decisions, inaccessible navigation or consistently worse comprehension        |
| Cells      | Three native controllers, required Dex/browser isolation, one-cell outage and pairwise 2–10 contract coverage | Peer cells remain usable, state stays private, cold/idle costs are inspectable  | Cross-cell disclosure, resource alias adoption or one controller failure breaking healthy peers      |

An authority or disclosure failure blocks promotion regardless of speed or cost. Required native campaign and controller/browser assertions must actually run before implementation handoff; report prerequisites honestly when unavailable. Human/real-model observations can remain unrun with a limited or inconclusive recommendation. Passing this change keeps the pilot opt-in; production rollout, larger campaigns and stronger tenancy need separate decisions.

### E. Ownership and compatibility choices

- **Persistence:** campaign definitions, membership, ordered stage requirements and accepted check references belong beside the existing work graph, with atomic member creation and idempotent request identity. Store no editable copy of issue status or OpenSpec tasks. Large outputs stay in retained evidence artifacts with identity/hash checks. Short SQL transactions and existing coordination own commits; no network or native waits run inside them.
- **Execution:** one controller/scheduler per cell owns all dispatch. A campaign-check module can own validation, source composition, operation/custody and result capture behind a small interface; reuse concrete native command/source adapters where the behavior is shared. Prefer a new explicit owner over a generic workflow engine or an aggregate facade exposing internals. Preserve captured policies, native guard versions and uncertain admission semantics.
- **Transport and UI:** add bounded typed campaign reads and stable resource selection to the existing native/web allowlists. Derive controller/session/cell identity from authentication, never from browser-supplied authority labels. Read-only projections can be cached only as observations and retain freshness; current mutation admission rechecks authoritative state.
- **Cells:** the pilot generalizes manifest cardinality and all-pair resource validation. Authentication remains exactly one configured group, with existing session expiry and revocation. Native shared-listener startup can continue requiring all configured controllers; only post-startup one-cell failure containment is promised. No shared cross-cell scheduler or aggregate private-data directory is introduced.
- **Resource scope:** three private homes named payments/search/docs are an example, not permanent product names. The required campaign runs in one qualified cell; two peers prove controller/browser isolation without borrowing its AX installation. Optional Basic Memory scenarios are marked skipped when that provider is unavailable, rather than broadening the required runtime dependency set. Synthetic credential sentinels detect leakage without personal secrets.
- **Rollback:** disabling pilot admission blocks new campaign activity while existing authorized stop, recovery, preservation and cleanup continue. Keep historical mission reads and migrated records readable; do not drop campaign tables or downgrade an active database as a rollback strategy. Existing issue workflows and two-team/local launch remain covered by regressions.

### F. Verification mapping

Use the quickest checks exercising the changed seam during implementation. Extend existing unit/integration suites for campaign normalization/transactions, stage readiness/publication, verifier custody, authenticated reads and cell resource checks. Keep full native campaigns and repeated evaluation opt-in using the existing extended/native routes. Build browser assets before browser regressions. Record exact resulting test names and commands in the implementation evidence rather than treating proposed new filenames as existing commands.

Required final evidence includes strict validation of this change, `pnpm check`, `pnpm test:all`, one declared native migration with the compatibility and restart/drift assertions, and the disposable three-cell Dex/browser journey. Interactive screenshots use the APM-installed `agent-browser` skill, first loading `pnpm exec agent-browser skills get core`, with a named task session, reproduction steps and retained snapshots. Close only that session. Fixtures use local bare remotes and owned temporary resources; no test pushes to user remotes.

After this change:

- General self-service tenancy, multi-org switching, quotas/billing and hostile-tenant worker infrastructure require their own proposal and threat/acceptance evidence.
- Generalized campaigns beyond three repositories/stages, production deployment compensation and new compatibility workload types require a separate scope decision.
- Real-model outcome studies or hosting/runtime changes are separate selected experiments; no second engine, PostgreSQL, Temporal, Elixir or Rust adoption is included.
