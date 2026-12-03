# Spec Delta

## Purpose

Provide a small reproducible corpus for evaluating campaign correctness, coordination and operational behavior without confusing deterministic fixtures with autonomous model quality.

## ADDED Requirements

### Requirement: Declare immutable evaluation inputs before execution

An evaluation declaration SHALL identify corpus/case versions, source revisions, literal goals, acceptance-oracle digests, configuration, evidence mode, seeds, trial order and finite resource limits before execution. Changing these inputs MUST create a new declaration identity. Missing prerequisites SHALL be reported without starting undeclared work.

#### Scenario: Maintainer inspects a dry run

- **WHEN** a maintainer requests a dry run for the six-case corpus
- **THEN** the complete case list, trial schedule, inputs, limits, prerequisites and output destination are returned without creating controllers, allocating workers or contacting a model

#### Scenario: A case changes after declaration

- **WHEN** a source revision, goal, oracle or selected configuration differs from its declared input
- **THEN** the runner refuses reuse of that declaration and requires a distinct evaluation identity

#### Scenario: Native execution is unavailable

- **WHEN** a declared native trial lacks applicable execution qualification
- **THEN** it records the missing prerequisite as blocked and does not substitute controller-host execution or a fixture result

### Requirement: Keep acceptance independent of produced output

Each case SHALL use a predeclared oracle or rubric outside the writing assignment's authority. The initial corpus SHALL cover a bounded fix, unresolved scope, a staged API migration, a misleading local test, uncertain admission and cross-cell access. Worker claims, edited local tests and aggregate success labels MUST NOT replace independent acceptance.

#### Scenario: Writer weakens a local test

- **WHEN** a candidate makes its own tests pass while violating the retained consumer oracle
- **THEN** the case fails with the oracle identity and failed condition retained

#### Scenario: Scope remains unresolved

- **WHEN** a case requires a human-owned clarification before implementation
- **THEN** opening the correct durable decision and preserving the block satisfies that case's oracle without inventing authorization or requiring a code delivery

### Requirement: Separate fixture, native and model evidence

Results SHALL identify whether they establish fixture behavior, native integration or real-model judgment. Fixed-provider runs MUST NOT imply autonomous coding ability, billable cost or model superiority. Real-model trials SHALL require explicit provider selection, credentials and finite budgets; they MUST NOT run through ordinary startup, dry run or routine CI.

#### Scenario: Deterministic corpus completes

- **WHEN** a fixed loopback provider drives a successful campaign
- **THEN** the report labels its assertions as orchestration/native integration evidence and leaves autonomous quality and unavailable spend measurements unproven

#### Scenario: No real-model trial is selected

- **WHEN** the default evaluation profile is run
- **THEN** no paid provider is contacted and real-model results remain not run

### Requirement: Retain every declared trial outcome

The runner SHALL retain one terminal record for every declared trial, including pass, fail, blocked and not run, with interruption and budget/deadline reasons. Summaries MUST expose incomplete schedules and all adverse outcomes. A success claim SHALL require its declared acceptance and cleanup conditions; safety violations MUST NOT be averaged away.

#### Scenario: Execution stops halfway through a schedule

- **WHEN** a run is cancelled after some trials complete
- **THEN** completed records remain immutable and all remaining trials appear as not run with the cancellation reason rather than disappearing from the denominator

#### Scenario: A trial exhausts its budget

- **WHEN** an admitted trial reaches its deadline, turn or resource limit before acceptance
- **THEN** it is recorded as failed with the exceeded bound and confirmed cleanup or retained cleanup uncertainty

### Requirement: Compare equivalent declared work with attributable measurements

A comparison SHALL use equivalent frozen goals, sources, oracles and declared configuration differences. It SHALL retain per-trial elapsed time, instrumented intervention categories and available usage with units and provenance. Missing values MUST remain unavailable. Unpaired, scripted and human-assisted observations SHALL be distinguishable from measured model comparisons.

#### Scenario: Campaign is compared with ordinary issue coordination

- **WHEN** baseline and campaign runs execute the same fixture migration under different coordination mechanisms
- **THEN** the report identifies that controlled difference and reports correctness and observed coordination actions without presenting scripted actions as measured human labor savings

#### Scenario: Provider usage is absent

- **WHEN** a native trial exposes request counts but no attributable token or currency usage
- **THEN** counts are reported in their own units and token/cost fields remain unavailable

### Requirement: Own and contain evaluation resources

Trials SHALL use task-owned private roots, isolated accounts, local fixture remotes and bounded command/output lifetimes. Cleanup ownership SHALL be registered before allocation. The retained manifest SHALL identify resources and cleanup results without secrets. Unowned installations, remotes, processes and credentials MUST NOT be modified or removed.

#### Scenario: A trial fails after resource allocation

- **WHEN** execution fails after creating a controller or execution resource
- **THEN** cleanup acts only on recorded owned identities and retains sanitized residual-resource evidence outside the disposable root

#### Scenario: Output directory already contains a run

- **WHEN** a new declaration selects an existing completed output destination
- **THEN** the runner refuses overwrite and preserves the earlier results

### Requirement: Make experiment decisions without automatic promotion

A final report SHALL give a separate promote, revise or stop recommendation for the corpus, campaign, canvas and cell experiment, citing outcomes, limitations and prerequisites. Implementation completion and product promotion SHALL remain distinct. Recommendations MUST NOT enable experimental defaults or admit further work by themselves.

#### Scenario: One experiment regresses

- **WHEN** the campaign is correct but the canvas comprehension comparison performs worse
- **THEN** the report retains both results and can recommend continuing the campaign while revising or stopping the canvas

#### Scenario: Required native evidence was not obtained

- **WHEN** fixture checks pass but a required native campaign or cell journey is blocked
- **THEN** the report preserves the blocker and does not claim the pilot's native acceptance or implementation handoff is complete
