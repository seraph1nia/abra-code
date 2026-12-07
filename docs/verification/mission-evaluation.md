# Evaluate ordinary work

The contributor corpus exercises decimal parsing, a durable scope decision,
cross-repository dependencies, a weakened local test, uncertain native admission
and team isolation. The historical campaign experiment and its evidence remain
in the [pilot results](mission-pilot-results.md).

## Fixture corpus

Run from the implementation checkout. A declaration binds the code revision,
fixture sources, acceptance oracle, schedule and finite resource limits.

```sh
pnpm evaluate:missions --dry-run
pnpm evaluate:missions --run --case E1 --case E2 --case E4 --case E5 --output /tmp/abra-evaluation-example
```

E3 and E6 fixture runs calibrate individual checks and report the native boundary
as blocked. Fixture results make no claim about model capability or cost.

## Qualified native corpus

Use a qualified, disposable AX environment and a fixed fixture provider. Declare
the exact environment and a new evidence destination. E3 uses only local
disposable API and consumer remotes, and retains the refused early admission and
both independently reviewed push results. E6 uses real Dex and three private
controllers with ordinary work records.

```sh
pnpm evaluate:missions:native --run --mode native --case E3 --native-environment /path/to/disposable/coding-execution.json --output /tmp/abra-native-evaluation-example
```

Read `manifest.json`, `summary.json` and the per-case evidence together. A lost
reply or interrupted run may leave custody to reconcile before an owned fixture
is released. See [AX execution](ax-native-execution.md) for qualification.
