# Spec Delta

## MODIFIED Requirements

### Requirement: Declare immutable evaluation inputs before execution

An evaluation declaration SHALL identify corpus/case versions, source revisions, literal goals, acceptance-oracle digests, configuration, evidence mode, seeds, trial order and finite resource limits before execution. Changing these inputs MUST create a new declaration identity. Missing prerequisites SHALL be reported without starting undeclared work.

#### Scenario: Maintainer inspects a dry run

- **WHEN** a maintainer requests a dry run for the declared supported case set
- **THEN** the complete case list, trial schedule, inputs, limits, prerequisites and output destination are returned without creating controllers, allocating workers or contacting a model

#### Scenario: A case changes after declaration

- **WHEN** a source revision, goal, oracle or selected configuration differs from its declared input
- **THEN** the runner refuses reuse of that declaration and requires a distinct evaluation identity

#### Scenario: Native execution is unavailable

- **WHEN** a declared native trial lacks applicable execution qualification
- **THEN** it records the missing prerequisite as blocked and does not substitute controller-host execution or a fixture result

### Requirement: Keep acceptance independent of produced output

Each case SHALL use a predeclared oracle or rubric outside the writing assignment's authority. The initial corpus SHALL cover a bounded fix, unresolved scope, ordinary cross-repository dependencies, a misleading local test and uncertain admission. Worker claims, edited local tests and aggregate success labels MUST NOT replace independent acceptance.

#### Scenario: Writer weakens a local test

- **WHEN** a candidate makes its own tests pass while violating the retained consumer oracle
- **THEN** the case fails with the oracle identity and failed condition retained

#### Scenario: Scope remains unresolved

- **WHEN** a case requires a human-owned clarification before implementation
- **THEN** opening the correct durable decision and preserving the block satisfies that case's oracle without inventing authorization or requiring a code delivery

### Requirement: Separate fixture, native and model evidence

Results SHALL identify whether they establish fixture behavior, native integration or real-model judgment. Fixed-provider runs MUST NOT imply autonomous coding ability, billable cost or model superiority. Real-model trials SHALL require explicit provider selection, credentials and finite budgets; they MUST NOT run through ordinary startup, dry run or routine CI.

#### Scenario: Deterministic corpus completes

- **WHEN** a fixed loopback provider drives a successful issue workflow
- **THEN** the report labels its assertions as orchestration/native integration evidence and leaves autonomous quality and unavailable spend measurements unproven

#### Scenario: No real-model trial is selected

- **WHEN** the default evaluation profile is run
- **THEN** no paid provider is contacted and real-model results remain not run

### Requirement: Compare equivalent declared work with attributable measurements

A comparison SHALL use equivalent frozen goals, sources, oracles and declared configuration differences. It SHALL retain per-trial elapsed time, instrumented intervention categories and available usage with units and provenance. Missing values MUST remain unavailable. Unpaired, scripted and human-assisted observations SHALL be distinguishable from measured model comparisons.

#### Scenario: Two versions of ordinary issue coordination are compared

- **WHEN** two versions run the same declared dependency fixture
- **THEN** the report identifies that controlled difference and reports correctness and observed coordination actions without presenting scripted actions as measured human labor savings

#### Scenario: Provider usage is absent

- **WHEN** a native trial exposes request counts but no attributable token or currency usage
- **THEN** counts are reported in their own units and token/cost fields remain unavailable

### Requirement: Make experiment decisions without automatic promotion

A final report SHALL give a separate promote, revise or stop recommendation for each evaluated supported behavior, citing outcomes, limitations and prerequisites. Implementation completion and product promotion SHALL remain distinct. Recommendations MUST NOT enable experimental defaults or admit further work by themselves.

#### Scenario: One experiment regresses

- **WHEN** one supported outcome improves while another regresses
- **THEN** the report retains both results and can recommend retaining the improvement while revising the regression

#### Scenario: Required native evidence was not obtained

- **WHEN** fixture checks pass but a required native issue journey is blocked
- **THEN** the report preserves the blocker and does not claim native acceptance or implementation handoff is complete
