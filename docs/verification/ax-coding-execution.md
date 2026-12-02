# AX coding execution qualification

> Historical dual-backend integration evidence at `16eeb6b`. Current operation is documented in [AX-native execution](ax-native-execution.md); the adapter and backend selection described below have been removed.

## Native results on 2026-11-30

Qualification started from Abra commit `49066c93e6dca4081045ffd8834b8534de62acdb`.
The [installation receipt](evidence/ax-qualification/installation.json) records
the tested images, storage and capacity. CLI, server and runner were built from
AX `v0.4.0-rc.2`, commit `f4fe6429d4c07442cfefda27ce0d1d9f9aed5868`, with
Go 1.27.4 and clean source build metadata.

Two task-owned clusters used private kubeconfigs. Direct Substrate v1.0.1 ran
the existing actor binding/replacement tests and the lightweight product
journey. The journey passed pause/resume, controller restart, verification,
Review, exact-head delivery and resource retirement. Its runner confirmed
cluster, worker volume, image tag, child process and private state cleanup.
Evidence remains under `/tmp/abra-ax-evidence-JfgGO4Oc/direct`.

AX's upstream local installation smoke test passed on its embedded Substrate
v1.0.0 deployment with Kind 0.32.0 and Kubernetes 1.36.1. A separate routine
service account received namespace-scoped pod/service reads, port forwarding,
PodCertificateRequest access and cluster trust-bundle reads. It could not read
Kubernetes Secrets. Two fresh CLI clients, each with a separate AX home and
with the earlier tunnel stopped, recovered the same Task and actor and
authenticated to guest services. See the
[reconnection receipt](evidence/ax-qualification/routine-reconnect.json).

The pinned Abra worker image, extended with the matching executable AX runner,
served readiness on port 80, authenticated OpenCode on 4096 and a fixture app
on 3333. Unauthenticated native requests returned 401. The plugin reported
guard version 2 and the configured Explore/Apply agent IDs. Mailbox binding,
local-only Git bundle import, native location reload and rebinding succeeded.
The candidate contained exactly `README.md` and `candidate.txt`. AX markers,
native state and configuration remained outside `/workspace/repo`.
See the [worker receipt](evidence/ax-qualification/worker.json).

## Pause qualification

The native probe used a deterministic model provider in a service-account-free
pod. It issued one shell tool invocation. That invocation generated a random
token in process memory, reported its start to the independent provider, waited
for release and then wrote its candidate and reported completion with that
token. The client discarded the accepted prompt reply, waited for the tool's
start, suspended the Task, stopped its tunnel, resumed through a fresh CLI
process and released the tool. No recovery prompt was submitted.

| Profile                | Result                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Stock managed profile  | Original tool did not complete. Task, actor, prompt and transcript survived. Independent count was one start and zero finishes. |
| Custom memory template | Original token completed with one start and one finish. One user prompt, an empty inbox and one candidate were retained.        |

The live stock template selected `SNAPSHOT_FIDELITY_ROOTFS`. This differs from
the volume-only description in the pinned runner guide. The
[profile implementation](https://github.com/google/ax/blob/v0.4.0-rc.2/internal/controller/profile.go)
and the live template establish the tested setting. ROOTFS restores files and
starts a new process tree. The memory template retained the original runner
and invocation. Receipts retain both the
[stock failure](evidence/ax-qualification/stock-continuity.json) and the
[memory result](evidence/ax-qualification/memory-continuity.json).

These initial receipts establish native worker and installation behavior. The
later adapter results below cover controller journeys, identical direct-backend
continuity, command-only interruption, access revocation and rollback. The memory
probe alone does not establish production qualification.

## Reproduce the installation

Use a private checkout and private state directories. Select an unused cluster
name and loopback registry port. The upstream smoke script uses the fixed Docker
registry name `kind-registry`. Require that name to be absent before starting so
the experiment cannot reuse another installation's registry.

```sh
git clone --depth=1 --branch v0.4.0-rc.2 https://github.com/google/ax.git ax-qualification
cd ax-qualification
test "$(git rev-parse HEAD)" = f4fe6429d4c07442cfefda27ce0d1d9f9aed5868
AX_LOCAL_CLUSTER=abra-ax-qualification REGISTRY_PORT=25183 CONTAINER_CLI=docker \
  bash hack/test-local-install.sh
```

The upstream script builds matching images, installs a private cluster and
deletes its cluster and newly created registry on exit. The qualification run
used `KEEP_CLUSTER=true` to run additional probes before explicit teardown.
Run the direct baseline with the existing disposable acceptance runner and
its `actor-connection` and `sandbox-gateway` cases.

The pilot requires an isolated installation boundary. AX's default server
NetworkPolicy permits other non-worker pods, and its lifecycle RPCs address
names without an expected UID. An isolated atespace alone does not enforce
exclusive controller access. Shared-space admission remains dependent on the
incarnation-binding requirement in the change specification.

## Native authentication decision

Implementation exposed a credential delivery gap. The pinned Task API defines
`spec.env` as non-secret and says `spec.config` is stored in plaintext and shown
by `ax get task`. The native fixture confirmed its synthetic OpenCode password
was readable in that output. A production worker password must not follow that
fixture path. See the
[pinned Task contract](https://github.com/google/ax/blob/v0.4.0-rc.2/pkg/apis/v1alpha1/task.proto).

The implementation uses the existing per-actor Substrate credential template.
Native and model credentials are submitted only to the authenticated Substrate
API. AX Tasks reference the private template and contain its UID and content
hash, alongside the original operation and shared resource receipts. Template
recovery and cleanup reuse the existing controller guards. The stock AX runner
receives that environment from Substrate and launches OpenCode normally.

This retains per-actor template management and uses no additional authentication
service or signing protocol. The adoption comparison must account for the
retained template work and any effect on Workspace snapshot reuse. AX owns Task
lifecycle and Gateway egress wiring. Application admission still requires a
matching workload qualification receipt before creating a Task.

## Draft verification and cleanup

`pnpm check` passed. `pnpm test:all` passed 159 suites with 715 tests and two
existing skips. Strict OpenSpec validation passed. These checks cover the draft
adapter and the earlier application admission refusal. The native AX product
journeys were pending at this checkpoint. This is not final verification of the
completed adapter. See the [validation receipt](evidence/ax-qualification/validation.json).

All three remaining fixture Tasks were suspended and deleted with their recorded
Task and actor UIDs checked first. Task deletion preserved shared Gateway and
template definitions. A failed golden-builder actor from the initial fixture
image was recorded and explicitly removed. Its runner binary had initially lost
its executable bit during the fixture copy; the corrected image booted and passed
the worker probes.

The final actor inventory was empty. The owned Kind cluster, registry container,
image tags, forwards and private state were removed. The shared deployment was
untouched. Sanitized logs and native probe receipts remain under
`/tmp/abra-ax-evidence-JfgGO4Oc`. See the
[cleanup receipt](evidence/ax-qualification/cleanup.json).

## Adapter acceptance on 2026-12-01

The common disposable runner now accepts `--backend substrate`, `ax`, or `both`.
It uses the same worker, source, role, archive and browser fixtures. `both` creates
separate installations and private credentials; it never converts an existing
cluster. Every subprocess, image tag, volume and forward belongs to the run.
The existing provider profile is copied without changing the source or its keys.

```sh
pnpm sandbox:acceptance \
  --provider-profile /absolute/private/client/provider.json \
  --k3d /absolute/path/to/k3d \
  --backend both --evidence /absolute/new/evidence-directory
```

Use `--check` for prerequisite validation without allocation. Repeat `--case`
to select a focused scenario. `sandbox-continuity` is a deterministic provider
and process-continuity probe, not a model-quality benchmark. `ax-operations`
also exercises isolated access, PostgreSQL restore and a controlled HTTP gateway
whose upstream credential rotates behind an unchanged virtual key. It never
rotates a user provider's real credentials.

The adapter probe passed on both backends: five distinct controller processes
prepared, paused, resumed, inspected and retired one native session. The accepted
prompt reply was discarded. An independent provider observed one tool start and
one finish with the same process-local random token, one native user prompt and
one Git candidate. AX ran on the project's Substrate v1.0.1 installation, with
matching rc.2 CLI/server/runner binaries and the stock runner in the extended
Abra worker image. The first complete direct-backend run passed all eleven
cases, including the full OpenSpec and lightweight browser journeys and cleanup.

The AX run exposed a real startup issue: Substrate supplies a read-only
`NODE_EXTRA_CA_CERTS` path when the egress trust-bundle volume is present. The
launcher now writes the provider CA to its own private file, appends the native
trust bundle and exports that file for OpenCode. It never writes to the native
mount. Real model requests and all four role-policy probes then passed.

| Workload qualification                                    | Stock ROOTFS profile            | Matching custom memory profile                                       |
| --------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------- |
| Original writer tool across lost reply, pause and restart | Failed; unavailable for writers | Passed on both the initial probe and Abra's adapter                  |
| Command-only repository setup                             | Not qualified                   | Passed through the controller with no model grant                    |
| Independent verifier and interruption/cleanup recovery    | Not qualified                   | Passed with retained custody, exact-head commands and no model grant |

This matrix qualifies the runtime behavior; project rollout also requires the
remaining workflow, access, recovery and delivery acceptance. An unqualified
profile cannot be admitted merely by selecting it in YAML.

Native evidence under `/tmp/abra-ax-integration-fyQAxIYm` distinguishes earlier
failed runs from the later fixes. Keep native receipts separate from unit fault
injection: lost create/delete replies, invalid UIDs, queued observations and
late generations also have focused CLI-protocol regressions in `ax.test.ts`.

The [lightweight delivery receipt](evidence/ax-qualification/adapter-lightweight.json)
records one Apply admission, controller restart, fresh verification and Review,
the exact delivered head, retained diff/history and mixed-backend rollback.
The [bounded repair receipt](evidence/ax-qualification/adapter-repair.json)
records a deliberate first-candidate acceptance failure, correction on the same
writer, distinct native Apply and Review sessions, two heads checked on different
verifier actors and delivery of the replacement head. The same repair fixture
[passed on both backends](evidence/ax-qualification/adapter-repair-comparison.json).
The [role probes](evidence/ax-qualification/adapter-roles.json) also discard a real
candidate RPC reply and recover its original committed head, adopting it once.

The [operational rehearsal](evidence/ax-qualification/adapter-operations.json)
passed independent writable Workspaces, command-only sessions, PostgreSQL and
server restart, snapshot continuity, changed-UID refusal, shared-resource
survival and empty final Task inventory. The
[network receipt](evidence/ax-qualification/adapter-access.json) distinguishes
five worker requests from two auxiliary title requests; it proves upstream-key
rotation, effective per-Task stop withdrawal, another Task continuing and a
verifier denied model egress with zero model prompts. AX debug attachment was
refused, and neighboring pod/API-forward access was denied.

Four same-port HTTP/WebSocket writers passed pause, handoff and replacement races
[on both backends](evidence/ax-qualification/adapter-preview-comparison.json).
The [preview receipt](evidence/ax-qualification/adapter-previews.json) retains
identities and connection outcomes; the [browser capture](evidence/ax-qualification/adapter-previews.png)
shows the selected application. The delivered revision and independent receipts
are visible in the [delivery capture](evidence/ax-qualification/adapter-delivery.png).
The [history receipt](evidence/ax-qualification/adapter-history.json) recovers
an interrupted page capture, retains all 20 messages and full 78,000-byte tool
evidence, then reads it after physical actor deletion and durable reopen.
The operations run's [secret scan](evidence/ax-qualification/adapter-secret-scan.json)
found no configured provider keys or derived native passwords in 122 retained
text files. Browser/app responses and Task metadata have separate assertions;
this scan does not claim coverage of arbitrary secrets.

Final repository checks passed: `pnpm check`, strict OpenSpec validation and
`pnpm test:all` (159 suites, 723 tests passed, two existing skips). Six Python
acceptance-runner tests also passed. The first full run exposed an iframe reload
race in an existing browser assertion; the test now waits for the old frame to
detach before submitting in the new frame. Its focused rerun and the full suite
passed. The [validation receipt](evidence/ax-qualification/adapter-validation.json)
records the dirty worktree's implementation file hashes, since the base Git
revision alone does not identify this uncommitted integration. These checks are
separate from native backend qualification.

The [full OpenSpec receipt](evidence/ax-qualification/adapter-openspec.json)
passed initial-plan rejection, baseline adoption, two controlled planning
attempts, browser approval, three Explore sessions and Apply on one writer,
fresh verification and independent Review, OpenSpec archive, exact-head delivery
and retirement. The [handoff capture](evidence/ax-qualification/adapter-handoff.png)
shows the earlier Explore planning delta selected during Apply. The candidate,
verified, reviewed and delivered head was
`5317dbe497c2efe5552ee983c930bb6dd21644bf`.

Earlier full AX attempts timed out under the shorter fixture deadline. A bounded
15-minute journey budget now accommodates the three sequential real-model
planning turns, Apply, Review and archive; production timeouts were unchanged.
The passing run took 549.23 seconds, with observed phase/tool progress; no
timeout-triggered prompt was added. Its [final inventory](evidence/ax-qualification/adapter-final-inventory.json)
contained no Tasks or actors; [cleanup](evidence/ax-qualification/adapter-final-cleanup.json)
confirmed removal of the owned cluster, volume, tags, forwards, children and
private state.

The [acceptance index](evidence/ax-qualification/adapter-acceptance.json) maps all
12 direct and 13 AX cases to passing native receipts, including the additional
repair fixture and AX-only operational rehearsal. Coverage combines the initial
baseline and focused corrective reruns; it does not claim a single all-cases AX
run. The source provider installation and user remotes were never changed.

## Persistent isolated pilot

Keep direct Substrate as the default. Select AX explicitly for one project in
`coding_execution`; the example configuration lists its declaration. Validation
is offline and creates no cluster, credential or worker. Enrollment and workload
qualification happen before Task creation. A Task keeps its captured backend,
installation, atespace, Task UID, actor UID, private template UID and immutable
inputs through controller restart and project configuration changes.

Use the pinned upstream installer with separately retained installation authority.
The executable implementation in ax_install.py (retired source `scripts/sandbox/ax_install.py`, available in Git history)
is the reproducible installation recipe used by acceptance: build all three AX
binaries from the checked commit; build and push immutable server, runner and
extended-worker images; install AX; publish the memory worker template; and apply
versioned Workspace and Gateway definitions. It also records the actual image
digests and namespace UID. Its automatic teardown is appropriate for qualification;
a persistent deployment must retain its own private state and storage.

The base template must start `/usr/local/bin/ax-runner`, pin its worker image by
digest, select the tested memory snapshot fidelity and mount a writable durable
`/workspace`. Keep OpenCode's home at `/home/node`, outside the candidate tree.
The Workspace initializes Git before its setup marker is created, so `.ax` stays
under `.git`. Repository source arrives separately as the exact controller-selected
Git bundle; repository setup follows the existing role preparation sequence.
Worker native control uses 4096; runner readiness uses 80 and metadata uses 8099.
All three are reserved from app previews.

Routine enrollment grants the controller Substrate editor access only to the
pilot atespace and Kubernetes reads of the AX namespace UID and selected
pods/services plus port forwarding. Retain the existing certificate renewal
procedure and private `actor.key`/provider profile. Do not copy administrator,
publisher or PostgreSQL credentials into routine state or Tasks. The pinned
upstream AX server itself has installation privileges, including cluster Secret
reads; isolate and account for that service rather than treating it as a worker.

The supported boundary is an **isolated installation with one trusted controller**.
Apply the acceptance ingress policy denying pod access to the AX API; use only
authenticated Kubernetes loopback forwards. An isolated atespace alone is
insufficient. AX lifecycle RPCs and the native CONNECT route address names rather
than atomically fencing an expected UID. Shared operation with an independent
principal able to replace resources is unavailable. Trusted host/cluster
administration is outside this boundary and must not race active assignments.
Run the neighbor and stale-route probes before attesting an installation.
Operator debug remains disabled: the pinned `ax ssh` guest services do not provide
Abra's assignment-level authorization and revocation boundary.

Qualification is a private, operator-controlled
`STATE/ax/qualifications/TEMPLATE_UID.json`, with these fields:

```json
{
  "schema_version": 1,
  "ax_revision": "f4fe6429d4c07442cfefda27ce0d1d9f9aed5868",
  "installation_uid": "REPLACE_WITH_AX_NAMESPACE_UUID",
  "atespace": "abra-lightweight",
  "template_uid": "REPLACE_WITH_OBSERVED_TEMPLATE_UUID",
  "template_hash": "REPLACE_WITH_OBSERVED_TEMPLATE_CONTENT_HASH",
  "image": "localhost/abra-worker@sha256:REPLACE_WITH_DIGEST",
  "profile": "memory",
  "workloads": { "writer": true, "commands": true }
}
```

The template hash is SHA-256 of canonical JSON for the ordered array of observed
`containers`, `resources`, `workerSelector`, `snapshotConfig`, and `volumes`;
absent array entries are `null`. Use the observed API representation, as the
installer does. Qualification binds the complete tested template, not only its
image or mutable name. Do not copy a provisional disposable-run receipt into a
persistent installation. Attest workloads only after their retained native
acceptance passes. A different image, profile, template content or installation
requires qualification again. ROOTFS remains ineligible for writers; it needs
separate command-only evidence before any command qualification is asserted.
Keep earlier qualification files until their captured owners drain. The initial
single-profile `ax/qualification.json` remains readable as a compatibility
fallback; replacing it cannot supersede a retained per-template qualification.

## Recovery, upgrade and retirement

Use the issue's existing pause/stop actions before infrastructure maintenance.
Stop revokes preview admission, drains owned requests, captures available history
and confirms suspension. An AX operation with an uncertain receipt keeps its
custody and capacity reservation. Inspect the original Task and native actor;
never delete the reservation or mint a new name to get past uncertainty.

| Observation                 | Existing next action                                                                                                         |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `AX_CAPACITY_WAIT` / queued | Inspect worker capacity; keep the original reservation and retry the original operation.                                     |
| `AX_INITIALIZING`           | Inspect original Task readiness and Workspace conditions; no prompt is authorized by readiness alone.                        |
| `AX_WORKSPACE_SETUP`        | Inspect the versioned setup commands and failed Workspace condition; preserve the original Task while repairing preparation. |
| `AX_CREDENTIAL_WAIT`        | Repair routine enrollment, namespace reads and effective access; reconcile the original operation.                           |
| `SANDBOX_IDENTITY`          | Preserve both resources and compare captured installation, Task, actor and template identities.                              |
| Uncertain command           | Reconcile the original operation, generation, actor and exact-head command receipt; do not rerun it as a new command.        |
| Incomplete archive          | Repair all native history pages for every session sharing the actor before retirement.                                       |
| Unconfirmed delete          | Read the original Task and actor; finish exact private-template cleanup only after absence is proven.                        |

AX copies Gateway egress rules at Task creation. Editing or deleting a Gateway
does not withdraw a running Task's grant. Rotate upstream provider credentials
at the existing model gateway behind its scoped virtual key. To withdraw one
running Task, stop/isolate that captured Task and confirm the postcondition
before reporting withdrawal complete. Other authorized Tasks can continue.
Changing inline worker credentials affects new resources; it is not a live
credential-rotation mechanism. Task metadata contains references and hashes,
while worker and model secrets remain in private Substrate templates.

This explicit OpenCode-server path does not use AX Model resources. All required
provider configuration comes from the existing private OpenCode profile, and the
controller selects native models as before. An AX Model registry entry is neither
required worker configuration nor an inferred model grant on this path.

Back up Abra's SQLite/object evidence, AX PostgreSQL and Substrate metadata and
snapshot storage as a coordinated set. Quiesce admissions and suspend Tasks
first. Retain resource and namespace UIDs, pinned image manifests, private
templates and the credentials needed to read the old evidence. For the bundled
AX database, the disposable rehearsal scales AX server to zero, runs
`pg_dump -U ax -d ax -Fc`, restores using `pg_restore --clean --if-exists`,
restarts PostgreSQL and AX server, and reconnects through a fresh routine client.
The snapshot remains in Substrate custody. Rehearse this sequence privately;
do not apply it to a shared database.

After restore, compare all captured identities before resume or deletion. A stale
AX database with a different Task UID must fail closed even if the native actor
survived. Preserve the affected Task for reconciliation. Restoring files or a
transcript does not establish that an in-flight writer survived. Renew routine
credentials separately; never change the captured installation UID to accept a
replacement cluster.

For worker-image and Workspace changes on the supported AX pin, publish new
versioned definitions and qualification files, change project configuration for
new admissions, then drain old owners on their captured backend. Preserve the
private provider profile while those owners drain; upstream gateway rotation
does not require changing it. An AX CLI/server/runner revision change requires
draining live owners under the old supported adapter first, followed by a
coordinated maintenance upgrade, backup and fresh qualification. Do not rewrite
live or historical executions. Rollback changes new
admissions back to direct Substrate; existing AX Tasks still drain through AX.
Retain the rollback backend until all owners and evidence checks are complete.
The native rollback rehearsal switched a project while its AX writer was live,
kept a second project on direct Substrate, drained the first issue through AX,
then completed a new direct Substrate research execution and reopened both after
restart. Only drained execution resources were removed. The shared Substrate
API, router, workers and snapshot store remain necessary for AX; the direct
golden profile remains available for rollback.
Only then remove private Task templates, shared definitions and the installation.
AX's upstream uninstall retains PostgreSQL state by default; deletion of retained
database or snapshot volumes is a separate operator decision.

## Ownership and adoption

| Responsibility                                                                         | Direct Substrate           | AX pilot                                            |
| -------------------------------------------------------------------------------------- | -------------------------- | --------------------------------------------------- |
| Per-actor egress policy creation/deletion                                              | Abra                       | AX via a versioned Gateway binding                  |
| Resource lifecycle                                                                     | Native actor calls         | AX Task calls, with retained Task and actor custody |
| Runner and Workspace setup                                                             | Abra worker startup        | Stock AX runner and Workspace setup                 |
| Native/model credentials                                                               | Private per-actor template | Same private per-actor template                     |
| Source, roles, prompt admission, verification, Review, delivery, archives and previews | Abra                       | Existing Abra owners                                |
| Installation services                                                                  | Substrate                  | Substrate plus AX server and PostgreSQL             |

The named responsibility removed from Abra is per-actor egress-policy wiring.
This is a modest reduction. Private templates remain necessary because AX Task
env/config are non-secret. Distinct private profiles also limit reuse of AX's
Workspace snapshot cache; do not claim a shared warm checkout or an automatic
cold-start improvement. The receipt's provisioning and attachment timings, CLI
calls and operator steps must be considered alongside the added services.

| Observed fixture (one sample per backend)                                      | Direct Substrate | AX memory |
| ------------------------------------------------------------------------------ | ---------------- | --------- |
| Controlled continuity, including five controller processes and cleanup         | 16.82 s          | 28.62 s   |
| Same bounded repair, two checks, two Reviews and exact-head delivery           | 205.76 s         | 290.64 s  |
| Full OpenSpec planning revisions, handoff, check, Review, archive and delivery | 515.80 s         | 549.23 s  |

These are elapsed acceptance times on disposable installations with ready
workers, not a throughput or model-speed benchmark. Real-model variability is
included in the repair figures. The AX operations receipt separately records
two fresh private profiles: provision/resume took 2.593/0.750 seconds and
1.623/0.679 seconds. Both profiles had distinct credentials and writable
Workspaces; the second is not proof of a shared warm Workspace cache. There is
no measured cold-host or reusable warm-cache advantage in this qualification.

Operators still publish and qualify the immutable worker image, enroll routine
credentials, retain per-actor templates, and manage Substrate snapshot storage.
AX adds builds and upgrades for the matched CLI/server/runner, a protected API
forward, versioned Workspace/Gateway definitions and PostgreSQL backup/restore.
Routine attachment additionally checks the installation and Task receipts before
using the existing authenticated native route. Credential rotation stays at the
existing model gateway; effective Task withdrawal needs confirmed suspension.
After drain, AX removes private Tasks/templates while shared definitions and the
direct rollback profile survive. These extra operator steps outweigh any claim
that AX eliminates Abra's execution integration.

The recommendation is an isolated, memory-profile, one-project opt-in. Keep
direct Substrate available and keep it as the default. Do not add a credential
bootstrap service, custom runner, signing protocol or shared-space broker merely
to enlarge the pilot. Broader rollout requires parity of the retained native
workloads and a useful measured operating-cost reduction.
