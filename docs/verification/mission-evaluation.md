# Evaluated mission pilot

This opt-in experiment adds a small evaluation corpus, one three-repository
migration, a read-only mission canvas and a bounded tenant-cell experiment.
SQLite still owns ordinary issue state. OpenSpec still owns planning. The existing
controller, scheduler and qualified AX execution path retain their responsibilities.

## Enable and disable

Add `mission_pilot: true` to the selected controller configuration and apply it
through the normal configuration workflow. The default is disabled. Campaign
creation and new check admission require both this setting and the current
Supervisor. A browser link, worker report or successful local test cannot grant
campaign authority.

The SQLite v2 upgrade preserves ordinary issues, batches and request identities.
Campaign definitions and member mappings commit together; retry the same request
ID with identical keyed input after a lost reply. Changed input requires a new
request. Campaigns are bounded to 2–3 repositories, 1–3 ordered stages and 32
ordinary members. No second work-status copy or scheduler is introduced.

Set `mission_pilot: false` to stop new campaign admission. Historical reads,
reconciliation of existing custody, preservation and cleanup remain available.
Keep the upgraded database and historical receipts. Disabling the pilot is not a
reason to drop tables, delete work or downgrade a database.

## Fixture corpus

Declare without allocating controllers or workers:

```sh
pnpm evaluate:missions --dry-run --output /tmp/NEW-mission-fixture
```

Run deterministic calibration:

```sh
pnpm evaluate:missions --run --output /tmp/NEW-mission-fixture
```

The six cases are E1 correct parser, E2 unanswered human compatibility decision,
E3 account identity migration, E4 misleading local tests, E5 lost admission reply
and E6 foreign-cell access. Case order is fixed. `--case E4` selects a subset;
`--seed 43` declares a different schedule identity. Goals, literal source versions,
oracles, limits, configuration and implementation bytes are hashed before work.
The implementation hash includes runtime, worker, contract, UI, agent assets and
native journey sources, package metadata and the dependency lockfile. Existing destinations and modified declarations are
refused; implementation changes during a run make a trial fail.

Fixture E3 and E6 retain useful calibration but remain `blocked`: a host-side
matrix or session-store test cannot substitute for delivered native work or the
three-controller journey. A selected blocked or failed case produces a nonzero
exit and an honest summary, with completed evidence retained.

## Native corpus and paired baseline

Select a task-owned, already qualified AX coding-execution JSON file. Its access
and qualification state must belong to that installation. Build the worker image
from this checkout: older images do not expose the explicit campaign-check binding. See
[AX setup](ax-native-execution.md). The fixed fixture gateway is prepared by
`tests/evaluation/native-provider.ts` with `missionFixture: true`; its TLS server
is `mission-provider.mjs`. It offers bounded, predeclared tool calls for the tiny
fixtures. It is not a model-quality study and uses no paid provider or subscription.
A normal command-only qualification gateway rejects model requests by default.

Run all six actual native cases:

```sh
pnpm evaluate:missions --run --mode native --configuration campaign \
  --native-environment /private/owned-controller/coding-execution.json \
  --output /tmp/NEW-mission-native-corpus
```

Run the ordinary issue/batch baseline against exactly the same literal work and
compatibility oracle:

```sh
pnpm evaluate:missions --run --mode native --configuration ordinary-issues \
  --case E3 --native-environment /private/owned-controller/coding-execution.json \
  --output /tmp/NEW-mission-native-baseline
```

The baseline explicitly records manual scripted stage checks and moving its own
API default ref to delivered A1 before ordinary contract admission. Those actions
do not acquire SQLite campaign clearance. Both configurations preserve separate
scope approval, command checks, independent Review, local delivery and retirement.
The baseline uses the same qualified command primitive for its external oracle.

Native corpus execution runs under the existing private Linux process-namespace
recipe, with `tini` or Docker’s `docker-init` as PID 1 to reap detached native
services. The runner refuses startup when neither is available. Each trial owns its controller, account directories, local remotes and
actors; cleanup runs between trials. Native E2 retains the original unanswered
human form across restart and never admits Apply. Native E5 observes the original
accepted prompt after a deliberately lost acknowledgement. E6 uses one qualified
campaign cell and two actual controller peers with the shipped Dex login flow.
Optional Basic Memory coverage is explicitly skipped when unavailable.

No environment file means native cases remain blocked; they never fall back to
host execution. Real-model work is not selected by these commands.

## Native campaign fault profiles

The smaller native command retains an immutable manifest before installing or
allocating anything and accepts only a new evidence directory:

```sh
pnpm sandbox:mission-pilot \
  --environment /private/owned-controller/coding-execution.json \
  --evidence /tmp/NEW-mission-trial --profile recovery
```

Profiles are `standard`, `recovery`, `incompatible-sdk`, `preflight-drift` and
`postflight-drift`. `--baseline` selects ordinary coordination; `--cells` adds the
three-cell journey to the standard campaign. Baseline/cells use the standard
migration. Fault injection is installed only into a disposable source copy.
No test hook is added to production publication or retirement.

Recovery discards a native prompt acknowledgement, restarts during a compatibility
command, observes the original actor/command, races stop with completion and
pauses durable retirement acknowledgement. Capacity stays reserved while custody
is uncertain; unrelated reads and approvals continue. An observed missing Task
never authorizes speculative replacement allocation.

The incompatible SDK passes its ordinary local syntax check but fails the frozen
external compatibility oracle. Contract work stays blocked while earlier delivered
refs and unrelated ordinary work remain usable.

## Source and acceptance model

The migration expands API A0 to A1, migrates SDK S0 to S1 and consumer C0 to C1,
then contracts API A1 to A2. A1 exposes equal legacy/new fields; S1 accepts both
API shapes and preserves transitional aliases. Seven positive combinations must
pass, and premature API removal and consumer migration must fail calibration.
The later API issue starts from the actual delivered A1 commit.

Only actually verified, independently reviewed, delivered and retired ordinary
members contribute to a check. A controller-owned source vector and oracle are
imported into a fresh command-only AX composite. Commands receive no model
credentials. Receipts bind campaign, stage, operation, generation, input hash,
actor and exact composite head. Stop, failed checks and source changes cannot
release a stage. Historical success is not current clearance.

Dependent admission, fresh returning-worker turns, publication and merge recheck
the stage prerequisites. Preflight drift refuses a write until the exact expected
ref is restored and independently rechecked. Publication is not a transaction over
independent repositories: a ref can move after the last read. Postflight retains
an actual write and its first observed stale reason, revokes clearance and allows
cleanup. Restoring/refetching the exact source plus fresh independent checks can
clear progression. The canvas retains the historical fault and distinguishes a
successful recheck from prevention or rollback.

Local branch preservation is not production deployment, distributed release
atomicity or protection against a hostile remote administrator. Stronger fencing,
protected immutable refs and deployment compensation need separate designs.

## Inspect and interpret

Open an ordinary member in Work and follow **Open this mission**. Stable selectors
include the controller identity, campaign and optional stage/receipt. The canvas
shows goal, dependencies, exact decisions, source vectors, oracle/input hashes and
separate verification, Review, delivery, compatibility and cleanup evidence.
Reads are bounded observations; they do not inventory unrelated workers, submit
prompts or manufacture acceptance. Foreign controller/cell selections fail closed.

`manifest.json`, immutable `trial-N-EX.json` records and `summary.json` retain the
schedule. A durable admission marker precedes each trial; if the native child
exits abruptly, the outer owner preserves completed rows, records the interrupted
trial as failed with cleanup unconfirmed, and records the remaining trials as
not run. A terminal schedule does not imply a passing run. Native subdirectories retain actor identities, commands, actual failures,
source vectors, controller/browser observations and cleanup results. Failed native
roots remain available when retirement is unconfirmed. Never delete custody to
make a rerun look clean. Inspect the original operation, observe the same actor,
then use the existing stop/reconcile path. Reusing the request identity is safe;
inventing replacement identities under uncertainty is not.

Browser snapshots/screenshots compare the same retained observations through the
ordinary inspector and mission view, including 390-pixel navigation. An external
deterministic output audit compares the projection against raw owned issue,
execution and acceptance storage. It is not a human review. The four comprehension
questions and answers are frozen before observation. With zero participants,
answer times, correctness and human minutes stay unavailable and the comprehension
recommendation stays inconclusive. A future study follows matrix C in the change:
matched snapshots, alternating order, 180-second question limits and a target of
three independent operators. Scripted actions, native assertions, model quality
and human comprehension remain separate measures.

The cell pilot trusts the host and isolates private controller/session/work roots
and explicit one-group membership. It is not hostile multi-tenant infrastructure,
self-service provisioning, billing or shared worker scheduling. Pairwise admission
covers all entries in 2–10-cell manifests, including native installation identities
and canonical state paths. Post-startup failure containment does not promise
partial startup while a configured controller is unavailable.

See the change's [task list](../../openspec/changes/pilot-evaluated-multi-repository-missions/tasks.md)
and [implementation evidence](../../openspec/changes/pilot-evaluated-multi-repository-missions/implementation-checkpoint.md)
for current completion, commands, failures and experiment recommendations.

The [experiment report](mission-pilot-results.md) records the final evidence,
retained failures and separate promotion decisions.
