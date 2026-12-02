# AX tooling verification

## ADDED Requirements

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
