# continuous-integration Specification

## Purpose

Give contributors automatic, reproducible feedback on code proposed for or pushed to the main branch through the repository's existing validation commands.

## Requirements

### Requirement: Validate main and pull requests targeting main

The repository SHALL run its CI workflow for pushes to `main` and for pull requests opened, reopened, or updated with `main` as their base branch. Pushes to other branches and pull requests targeting other branches MUST NOT trigger this workflow.

#### Scenario: Main receives a push

- **WHEN** a commit is pushed to `main`
- **THEN** the CI validation job runs for that push

#### Scenario: Pull request targets main

- **WHEN** a pull request targeting `main` is opened, reopened, or updated
- **THEN** the CI validation job runs for the pull request's current revision

#### Scenario: Work targets another branch

- **WHEN** a branch other than `main` receives a push or a pull request targets another base branch
- **THEN** that event does not start this workflow

### Requirement: Reproduce installation and contributor checks

CI SHALL install the workspace on Linux with the project's pinned Node and pnpm versions using its frozen lockfile, including developer dependencies and required installation lifecycle scripts. CI SHALL check formatting, linting, TypeScript types, Effect diagnostics, report-template types, configuration-schema consistency, license evidence, unit/integration tests, native/installation end-to-end tests, and the plugin build. A failed installation or check MUST fail the job; formatting and lint checks MUST NOT automatically rewrite committed files to conceal failures.

#### Scenario: Clean checkout passes validation

- **WHEN** the frozen installation and every required check succeed on a clean checkout
- **THEN** CI reports a successful validation job

#### Scenario: Validation fails

- **WHEN** installation, formatting, linting, type checks, schema consistency, license verification, tests, or build fails
- **THEN** CI reports a failed job with the failing step identifiable in its logs

#### Scenario: Lockfile does not match manifests

- **WHEN** package manifests require a dependency resolution different from the committed lockfile
- **THEN** the frozen installation fails rather than updating the lockfile

### Requirement: Run isolated checks with bounded resources

CI SHALL run checks with read-only repository permissions and no personal provider or forge credentials. Reporter Playwright Chromium prerequisites SHALL be provisioned before unit/integration tests execute, and end-to-end browser prerequisites SHALL be provisioned before native browser acceptance executes. Test repositories and pushes SHALL remain disposable and local. The job SHALL have a finite timeout, and a newer run for the same pull request or branch ref SHALL cancel a superseded run without canceling runs for unrelated refs.

#### Scenario: Reporter integration checks run on a fresh runner

- **WHEN** CI reaches unit/integration tests on a fresh runner
- **THEN** the reporter's pinned Playwright Chromium and required system libraries are available for its existing integration tests

#### Scenario: End-to-end checks run on a fresh runner

- **WHEN** CI reaches native/installation end-to-end tests
- **THEN** browser prerequisites and locally installed CLIs are available and tests use local model fixtures and disposable repositories

#### Scenario: Another revision supersedes a run

- **WHEN** a new run starts for the same PR or branch ref while an earlier run remains active
- **THEN** the earlier run is canceled and unrelated PR/ref runs are unaffected

#### Scenario: A command hangs

- **WHEN** validation exceeds the configured job timeout
- **THEN** GitHub Actions terminates the job rather than allowing unbounded execution

### Requirement: Focused feedback preserves complete acceptance coverage

Contributors SHALL have a documented fast test tier that needs no browser, native service, remote credentials or repository lifecycle. Required full checks SHALL retain integration, native, installation and browser acceptance coverage after test reorganization. Dependency-aware checks MUST include affected shared packages and consumers; a focused pass MUST NOT be reported as complete acceptance.

#### Scenario: Contributor changes a pure projection

- **WHEN** the documented fast tier runs in the supported installed toolchain without browser or native-service prerequisites
- **THEN** its pure and in-memory behavior checks complete without launching those resources

#### Scenario: Shared contract changes

- **WHEN** validation selects work affected by a shared package change
- **THEN** the owning package and affected application/runtime consumers are checked rather than treating the shared package as an isolated leaf

#### Scenario: Test suite is reorganized

- **WHEN** behavior tests move between fast, integration and native tiers
- **THEN** the full validation commands continue to execute every required behavioral scenario and any failures retain a nonzero result

### Requirement: Measure synchronization and rendering costs reproducibly

Verification SHALL record revision, toolchain, fixture population, command scope and comparable before/after measurements for resource reads, emitted/refetched state, initial browser assets and export preparation. It SHALL distinguish deterministic call counts from real latency. Performance checks MUST NOT pass by omitting supported features, moving eager bytes between chunks or excluding required work.

#### Scenario: Task detail is measured among unrelated active work

- **WHEN** the task-read fixture increases unrelated retained issues and native workers
- **THEN** measurements show no unrelated native-session or lead observations and no fleet-readiness pass for the selected task

#### Scenario: Initial browser load is compared

- **WHEN** a production build is compared with its recorded baseline using identical fixture and compression settings
- **THEN** all initially requested scripts and modulepreloads are included and deferred capability behavior is exercised separately

#### Scenario: Export preparation is measured

- **WHEN** multiple saved documents use one renderer identity
- **THEN** measurements distinguish shared application preparation from document-specific diagram preparation and prove that later exports do not compile another application

#### Scenario: History benchmark is retained

- **WHEN** communication or query boundaries are restructured
- **THEN** the existing 35 communication distributions retain their bounded native-read behavior with fixture limitations stated

### Requirement: Final refactor evidence matches retained source

Acceptance evidence SHALL identify the final source and required check results, exercise disposable native/browser restart and offline-export journeys, and retain named evidence outside removed fixture resources. Prior review results or deleted scratch screenshots MUST NOT stand in for final proof. No test SHALL push to user remotes, restart the operator service or silently use a paid provider.

#### Scenario: Final checks follow staged implementation

- **WHEN** all planned refactor stages are implemented on a frozen source revision
- **THEN** the required check, unit/integration, end-to-end, build, configuration-schema and licensing results are recorded for that source

#### Scenario: Disposable journey finishes cleanup

- **WHEN** native and browser fixtures remove their owned installations and processes
- **THEN** retained results and named desktop/narrow-screen screenshots remain accessible outside those removed resources with cleanup status recorded

#### Scenario: Prerequisite is unavailable

- **WHEN** an acceptance journey cannot run because a required browser or local tool is absent
- **THEN** evidence identifies the missing prerequisite and the journey remains unverified instead of using prior source results or substituting another provider

### Requirement: Enforce frontend correctness in normal contributor checks

Normal contributor validation SHALL check frontend hook ordering and dependencies, render purity, unsafe state synchronization and actionable accessibility violations across both applications and shared presentation. Known valid exceptions SHALL have narrowly scoped explanations. Global disables or automatic fixes MUST NOT conceal defects or weaken existing Effect and package-boundary checks.

#### Scenario: Contributor introduces a hook or render defect

- **WHEN** a frontend edit introduces invalid hook usage, an unexplained dependency omission or an impure render operation covered by the configured rules
- **THEN** the normal static check fails with an actionable source location

#### Scenario: Contributor introduces an inaccessible action

- **WHEN** a covered owned control loses its accessible name or another enforced accessibility rule is violated
- **THEN** normal validation fails instead of requiring a separate audit command

#### Scenario: Accessible scroll region needs a justified exception

- **WHEN** a keyboard-scrollable region or reusable primitive triggers a rule that does not represent an accessibility defect
- **THEN** a narrow documented exception preserves its intended behavior while unrelated rule violations still fail

### Requirement: Exercise frontend setup and cleanup diagnostics

Supported development entries SHALL exercise repeated render and effect setup/cleanup diagnostics. Subscriptions, generated-view processors, timers, pending reads and local persistence SHALL remain correct across that lifecycle and source refresh. Diagnostics MUST NOT duplicate submissions, form replies, native Stop requests or active observers, and disposal MUST NOT stop native work.

#### Scenario: Development lifecycle repeats setup and cleanup

- **WHEN** the workspace is mounted under development diagnostics and a generated surface replaces a revision
- **THEN** the active view remains usable with one active observer per owner and no disposed processor reused as the current view
- **AND** timers, listeners and reads from retired owners are released

#### Scenario: Hot refresh occurs while input is being edited

- **WHEN** supported frontend source refresh occurs with a composer draft, native form edits and retained selection
- **THEN** the documented development flow preserves their supported state without replaying admission, replies or tool calls

### Requirement: Verify presentation with behavioral geometry and style assertions

Frontend acceptance SHALL cover shared widgets in live, frozen and portable hosts at desktop, 375px and 390px widths in both themes. Regressions SHALL assert relevant computed typography, geometry, selected states, editing and retry behavior in addition to retained screenshots. A visible component or passing export build alone MUST NOT establish readable rendering.

#### Scenario: Widget title is constrained to a decorative column

- **WHEN** a layout regression makes an offline task title occupy a 7px column
- **THEN** the portable catalog acceptance fails even if all expected text exists and the HTML build succeeds

#### Scenario: Vendor reset replaces owned typography

- **WHEN** a vendor style resets owned heading size, weight or font family
- **THEN** computed-style acceptance fails in the affected ordinary or portalled host

#### Scenario: Input or retry behavior regresses

- **WHEN** typed custom-choice newlines disappear, a supported date-time default renders empty or evidence refresh no longer retries failed diagram preparation
- **THEN** the corresponding user-interaction acceptance fails with the observed mismatch

### Requirement: Enforce the complete initial JavaScript budget

Production browser acceptance SHALL measure the complete initial script and modulepreload graph for fixed empty-chat and populated-chat fixtures under the same toolchain and compression settings. This change SHALL reduce total initial gzip JavaScript below its matched baseline and retain a checked-in ceiling. Later checks SHALL fail when that ceiling is exceeded.

#### Scenario: Main entry is split into several eager chunks

- **WHEN** a build moves code from the main entry into eagerly requested shared chunks
- **THEN** all those bytes remain included in the measured total and splitting alone does not count as a reduction

#### Scenario: Optional capability is deferred

- **WHEN** optional report, Markdown or diff code is removed from an unnecessary initial path
- **THEN** matched initial totals decrease and opening the capability still proves its supported behavior, pending state and failure recovery
- **AND** no supported renderer is removed or replaced solely to meet the budget

#### Scenario: Verification machine differs from the audit machine

- **WHEN** final performance evidence is collected
- **THEN** it records the supported Node/pnpm versions, source identity, fixture, compression, graph and actual before/after totals
- **AND** the earlier audit's unsupported Node version and individual chunk sizes are not treated as a comparable baseline

### Requirement: Prove long-conversation render locality

Frontend performance acceptance SHALL distinguish deterministic message-render work from elapsed latency using a retained long-conversation fixture. Composer edits and single-message updates SHALL be checked independently. A reduction obtained by omitting history, disabling tools or removing accessibility MUST NOT count as success.

#### Scenario: Composer editing is measured

- **WHEN** acceptance types 100 characters with 1,000 retained messages loaded
- **THEN** unchanged historical message-content render counts remain unchanged and measurements identify the fixture and command
- **AND** draft persistence, focus and submission recovery remain independently verified

#### Scenario: History and streaming are measured

- **WHEN** acceptance appends one streaming update and loads another history page
- **THEN** unchanged message contents avoid a whole-transcript render, message order and anchors remain correct and older content stays reachable

### Requirement: Controller graph scenarios exercise production semantics

The default controller test fixture SHALL enforce the shipped graph's dependency, ownership, idempotency and history behavior. Tests SHALL run with private graph state and release it on failure and success.

#### Scenario: Claim with an open prerequisite

- **WHEN** a test creates a parent and dependent child and attempts to claim the child while the parent is open
- **THEN** the graph returns `NOT_READY`, preserves the child's previous status and records zero claim events
- **AND** after the parent's owner closes it, an eligible claim by the child’s owner succeeds and its history records one claim across an identical retry

### Requirement: Build checkout web assets once in routine Linux CI

Routine Linux CI SHALL build the checkout's production web assets once and use that output for tests of the built workspace. The job SHALL also verify plugin packaging and offline renderer preparation. Local full-test and full-build commands SHALL each prepare their prerequisites when run independently.

#### Scenario: Fresh Linux job

- **WHEN** routine CI runs against a clean checkout
- **THEN** the job builds the checkout web assets once, runs every routine test project, packages the plugin and prepares the offline renderer, with an identifiable failure if any step fails
- **AND** disposable installation journeys continue to build in their own installation roots when the journey verifies that behavior

#### Scenario: Standalone contributor commands

- **WHEN** a contributor invokes either the full test command or the full build command with the checkout's web output absent
- **THEN** the selected command builds the assets required for its own work

### Requirement: Reproduce committed AX protocol generation

Contributor and CI checks SHALL verify that committed AX protocol contracts reproduce from the pinned input and generator toolchain after frozen installation. Regeneration SHALL require neither a registry account nor network access. Input, dependency or generated-output drift MUST fail a required check without rewriting committed files to conceal the discrepancy.

#### Scenario: A contributor verifies a clean generated tree

- **WHEN** generation verification runs after frozen dependency installation with network access unavailable
- **THEN** it reproduces the committed AX message and service contracts from their pinned inputs and reports success without external registry access

#### Scenario: Generated files or protocol inputs drift

- **WHEN** generated output is edited, stale, missing or accompanied by unexpected generated files, or a protocol input no longer matches its pinned provenance
- **THEN** required verification fails with the affected paths identified and leaves committed files unchanged

### Requirement: Discover AX operator regressions in routine tests

The normal test commands and CI SHALL execute enrollment, gateway-validation, controller-credential and acceptance-runner behavior regressions without separate Python discovery. Tests of operator failure paths SHALL use private fixtures and need no live AX cluster, personal credentials or paid provider. Expensive native journeys SHALL remain explicitly selectable with retained final-source evidence.

#### Scenario: Routine verification runs

- **WHEN** the contributor or CI runs the documented full routine test command
- **THEN** it executes enrollment interruption/conflict, gateway configuration-drift, workload-recovery, credential-renewal and runner failure/cleanup regressions and fails on a rejected assertion

#### Scenario: Former Python coverage is replaced

- **WHEN** credential and acceptance tests move into normal discovery
- **THEN** coverage retains concurrent renewal, interrupted publication, expiry/backoff, invalid material, revocation, lock-owner death, timeout/interruption evidence, secret sanitization and owned-process cleanup behavior without launching a Python test helper

#### Scenario: A native acceptance case is selected

- **WHEN** the replacement runner receives a documented case selection with valid native prerequisites
- **THEN** it executes the selected existing AX journey against disposable owned resources and retains source-bound outcomes, cleanup status and sanitized evidence outside removed private state

#### Scenario: Native prerequisites are missing

- **WHEN** a required native tool, stable-process cleanup capability or configured model-access prerequisite is unavailable
- **THEN** verification reports the missing prerequisite and leaves that native acceptance unverified rather than claiming success from routine tests, historical evidence or another provider

### Requirement: Exercise expensive boundaries at the level that establishes their behavior

Routine verification SHALL cover supported UI and export behavior with bounded process startup. Equivalent reader and policy permutations SHALL run without a browser or external compiler. The supported installation and offline handoff SHALL retain a real build, install and browser check.

#### Scenario: Many evidence combinations reach one reader

- **WHEN** coverage exercises matching, earlier, missing and uncertain evidence
- **THEN** reader-level cases validate each classification and a real browser proves a decision displays the correct classification.

#### Scenario: Installed renderer is exercised

- **WHEN** two captured documents are exported in a fresh installation without the compiler, source cache or access to the build checkout
- **THEN** the relocated files open offline and independently show their captured content and diagrams. Corrupt bundle evidence refuses export.

#### Scenario: Signed-in collaborators cross the real access boundaries

- **WHEN** Alice and Bob sign in separately through Dex in Payments and Carol signs in to Search
- **THEN** Bob can find Alice’s task and continue the conversation, Carol cannot find or open the task by direct link, and revocation and authorized preview access are exercised through the running installation.

#### Scenario: Suite cost is compared

- **WHEN** a suite reorganization is assessed on matched host, worker settings, build scope and supported behavior
- **THEN** the evidence reports end-to-end routine wall time, file durations and process counts, identifies retained boundary coverage and distinguishes savings from feature retirement.
