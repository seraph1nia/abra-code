# AX local execution

AX owns the local Kind cluster, its bundled platform, native worker pool, Tasks,
Workspace preparation and Gateway binding. Abra owns issue state, source import,
assignments, prompt admission, approvals, checks, independent Review, history and
delivery. The supported boundary is one trusted controller on an isolated local
installation. Administrators quiesce Abra mutations before destructive maintenance;
AX name-only lifecycle RPCs do not atomically fence concurrent replacement.

## Install stock AX

Use Linux with a running rootful Docker engine, kernel 6.8 or newer and sufficient
memory for concurrent workers. This implementation qualifies AX **v0.4.0-rc.2**,
its bundled Substrate **v1.0.0**, and Studio **v0.4.0-rc.2**. The checked
[release contract](../../packages/ax/src/release.json) records
source revisions and immutable images. Do not select a separate Substrate release.

```sh
curl -fsSL https://raw.githubusercontent.com/google/ax/v0.4.0-rc.2/install.sh -o /private/install-ax.sh
AX_VERSION=v0.4.0-rc.2 AX_STUDIO_VERSION=v0.4.0-rc.2 sh /private/install-ax.sh
export PATH="$HOME/.ax/bin:$PATH"
ax version
ax-studio --version
ax local start
ax local status
```

The Studio override matters: this AX installer otherwise selects Studio rc.1.
The ordinary cluster is **ax-local**, which stock Studio discovers. Use private
`KUBECONFIG` when isolating installations. Native AX installs Kind/kubectl and
owns start, status, stop, delete and unhealthy reconciliation. Abra never installs
or repairs the platform on startup. A conflicting context or registry is an error
to inspect, never permission to replace it.

Enrollment also uses the standard `kubectl-ate` CLI built from the bundled
Substrate commit in the release contract. It only supplies the native API client;
it does not install a second platform or worker pool.

With Go 1.27 or newer and Git, build only that pinned client:

```sh
git clone --branch v1.0.0 --depth 1 https://github.com/agent-substrate/substrate.git /private/substrate-cli
git -C /private/substrate-cli rev-parse HEAD
# Must be b34fbee742906494b5eb4f1f36987176bf8770a4
(cd /private/substrate-cli && CGO_ENABLED=0 go build -trimpath -o "$HOME/.ax/bin/kubectl-ate" ./cmd/kubectl-ate)
```

## Subscription gateway

The primary local setup uses a ChatGPT subscription through a regular Kubernetes
LiteLLM Deployment and Service. Select the model explicitly. No separate paid API
key or automatic fallback is used. LiteLLM **1.111.0** is pinned by digest. One
process, one worker and the `Recreate` deployment strategy own the writable OAuth
PVC. PostgreSQL persists model-scoped virtual keys. Master keys, refresh tokens and
private TLS keys stay in operator files/Kubernetes Secrets, outside worker state.

```sh
pnpm ax:gateway prepare --kubeconfig /private/kubeconfig --state /private/gateway --model chatgpt/YOUR_MODEL
pnpm ax:gateway login --kubeconfig /private/kubeconfig --state /private/gateway
pnpm ax:gateway start --kubeconfig /private/kubeconfig --state /private/gateway
pnpm ax:gateway probe --kubeconfig /private/kubeconfig --state /private/gateway
```

`login` is an explicit interactive operator step. Authentication expiry/revocation
requires another explicit login; proxy request threads raise an authentication
error instead of starting unattended login. `probe` verifies strict HTTPS,
streaming and a requested tool call using the existing scoped key. Workers reach
`https://litellm.abra-model.svc.cluster.local/v1` through AX credential injection.
The gateway publishes its public origin CA to native egress, preserving system
roots. No static IP, external EndpointSlice, Compose bridge or node hosts patch
is involved. Model requests never disable TLS verification.

An explicitly selected old Compose gateway can be cut over with
`ax:gateway import-compose --compose-project NAME --compose-directory PRIVATE_DIR
--provider-profile PRIVATE_PROFILE` and the usual kubeconfig/state flags. It
verifies ownership and stops the selected old writer **before** copying current
login and key database state. Volumes and backups remain preserved. A partial
cutover leaves the old writer stopped: inspect and finish recovery before starting
any writer. Do not independently refresh two copies of the same subscription.

## Publish the worker and enroll

1. Run `pnpm ax:worker --output /private/worker-image.json`. It builds the approved
   worker and pinned AX runner, publishes an immutable digest to AX's documented
   loopback `kind-registry`, and refuses conflicting/stopped registry identities.
2. Copy [plan.example.json](../../scripts/sandbox/ax/plan.example.json) to a private
   operator directory. Set administrator/CLI paths and that worker digest. Keep
   the release block and native default pool. Choose versioned profile/Workspace/
   Gateway names. A memory ActorTemplate is required; stock ROOTFS profiles do not
   preserve a running tool. Native Worker API labels are empty, so do not select
   the Kubernetes pod label as a worker selector.
3. Run `pnpm ax:enroll /private/plan.json --state /private/controller`.

Enrollment creates only application resources, uses the native `ate-workers/
ax-workers` pool, preserves default labeled credential grants and independent
Studio Tasks, appends the controller's ingress/viewer grants, and tightens the
native AX API NetworkPolicy. Repetition reuses matching resource UIDs and recipes.
An ownership/definition conflict is reported before publication. A private v2
operation journal records intent before each change and captures resulting UIDs
before proceeding. Retrying the same interrupted recipe reconciles those effects
under an installation lock. Replaced identities or uncertain ownership require
explicit inspection. No retry adopts a same-name replacement or rotates keys.

Routine state includes `coding-execution.json`, public placeholder providers,
scoped Kubernetes/token-file configuration, projected native TLS identity and a
TypeScript renewal running inside the controller. It contains no administrator/publisher credential, model
key or Secret-read grant. Renewal can request only its own tokens and copy its
own tunnel's projected certificate. Expired/revoked delegation requires explicit
enrollment. Keep operator and routine directories separate and private.

Copy `coding-execution.json` into the repository's `coding_execution` YAML
section, then use `pnpm config:validate`, `pnpm config:apply` and `pnpm doctor`.
Files survive process restarts; configuration operations never bootstrap AX.

## Cluster endpoints

Enrollment publishes private host endpoints for AX, the native API and the actor
router. The controller uses those endpoints with routine port-forward grants
denied. Follow [endpoint verification and maintenance](ax-endpoints.md) during
cutover, renewal and native recovery.

## API-key mode

Explicit provider API-key workloads use AX Gateway directly with LiteLLM absent.
Publish the real key in an operator-managed Secret in `ax-system` with
`ax.io/credential: "true"`. Use an `ate-secret://k8s.io/default/ax-system/NAME/KEY`
reference, approved HTTPS origin and `ax-placeholder` in public provider settings.
Change the plan's `model_access` and trust declarations for that mode; public
system roots require no custom origin CA. Never replace the native namespace
policy or remove its default grants. Provider/model selection is explicit in both
modes; no routing failure authorizes a different model.

## Qualification and observations

Copy [probes.example.json](../../scripts/sandbox/ax/probes.example.json) with the
intended public providers and a harmless authenticated HTTPS request such as
`/v1/models`, then run:

```sh
pnpm ax:qualify /private/controller/coding-execution.json /private/probes.json /private/evidence
```

This machine producer allocates three temporary owned Tasks. It verifies shared
preparation with independent writes, authenticated native control, process-memory
continuity, writer requests, command-worker isolation and denied native bypasses.
It admits no model prompt and rotates no key. Only passing probes with confirmed
cleanup publish `STATE/ax/native/WORKSPACE_UID.json`. Never hand-author a receipt.

Qualification v4 binds the generated/canonical launch contract, both workload modes,
release/images, actual Workspace/profile, both Gateway selections,
installation UID, principal and finite named access/trust declarations. Changed,
recreated or unreadable inputs refuse new allocation. Status/resourceVersion
updates and key-value rotation under the same approved reference are distinct
from definition drift. Existing Task custody remains captured independently.
Doctor reports setup/access/declaration/qualification blockers without starting,
installing, repairing, resuming, reading model Secrets or admitting prompts.
Provider-call success is separately tested by qualification and workload probes.

## Stop, restart and recover

Pause active Abra assignments and verify that **all** Tasks are checkpointed
before `ax local stop`. Quiesce the subscription writer with `ax:gateway export`
when making an external backup. `ax local start` starts the cluster; explicit Abra
Resume continues an eligible original Task/session/prompt and approval identity.
A normal retry cannot undo an administrator's suspension. Preview never resumes
work and refuses stopped Tasks. Abrupt loss preserves uncertainty; a successful
cluster start alone proves no uncheckpointed continuity.

Native recovery can restore default ingress/trust/isolation definitions. Existing
qualification then refuses admission. Inspect the drift, run explicit enrollment,
restore the gateway's public trust if needed and requalify. Preserve original
Task/actor/Workspace custody. Do not delete work to suppress a diagnostic.

The stock rc.2 restart was observed to return a transient Kubernetes-admin
Forbidden while RBAC initialized. The cluster continued booting. After read-only
readiness checks, an explicit second native start succeeded with the original
Task still suspended. This is an upstream limitation, not application auto-repair.
Bundled v1.0.0 also lacks v1.0.1's Secret cache, egress hardening and improved
slow-resume/policy diagnostics; do not claim those guarantees or timing bounds.

Before deleting a cluster, export **current refreshed** state outside it:

```sh
pnpm ax:gateway export --kubeconfig /private/kubeconfig --state /private/gateway --backup /private/NEW-backup
# After deliberate native deletion/recreation, use fresh state:
pnpm ax:gateway restore --kubeconfig /private/NEW-kubeconfig --state /private/NEW-gateway --backup /private/NEW-backup
```

Export quiesces the writer and includes current writable login, key database and
private configuration/TLS, with a checksum manifest. It leaves the writer stopped.
`start` resumes the existing PVC without reseeding old auth. `recover` explicitly
returns a current backup to the original quiesced gateway only when private key/
TLS identities still match. Missing/invalid backups require explicit new login/
keys. Never seed the initial Compose copy over refreshed state.

A recreated installation needs fresh enrollment and qualification. Old execution
records retain their original installation/Task/actor UIDs; they cannot adopt a
same-name successor or fabricate delivery. Preserve retained history and reconcile
old work explicitly. Unsupported direct-platform records are deliberately rejected
by this greenfield migration. Old experimental clusters receive a fresh-install
path, without automatic migration or teardown.

## Studio and verification

Run `ax studio --no-open --port 18088` with the same `KUBECONFIG`; it is a separate
local administrator UI. It is optional. [Retained Studio evidence](evidence/ax-local/)
shows a real enrolled Task, shared Workspace and logs, external suspend observed by
Abra, explicit native resume and continued access after the browser closes.

```sh
pnpm sandbox:acceptance --gateway-state /private/gateway --gateway-kubeconfig /private/kubeconfig --check
pnpm sandbox:acceptance --gateway-state /private/gateway --gateway-kubeconfig /private/kubeconfig --evidence /tmp/NEW-native-proof
```

Acceptance owns a uniquely named stock AX-local installation and private state.
It first proves direct API injection with LiteLLM absent, transfers the single
subscription writer using current exports, runs configured subscription and native
product journeys, and returns current refreshed state before deleting its cluster.
Failure to return that state preserves private recovery state and the cluster.
Fixtures use disposable Git repositories/recording forges and never push to user
remotes. Source-bound evidence and cleanup inventories stay outside credentials.
Historical direct-platform and adapter evidence remains historical.

Acceptance sets `reasoningEffort: "low"` in its private enrollment and qualification
inputs for the small parser task. The selected model and operator defaults stay
unchanged. The gateway fixture still deliberately sleeps for 75 seconds to give
the observer time to exercise pause/resume.

The TypeScript runner enters a private Linux user/PID/mount namespace using
`unshare`, with its own `/proc` and the caller's UID/GID. Its child cleanup cannot
inspect or signal desktop applications. Temporary fixtures and browser sockets
are private to the run. Docker access and networking remain shared; AX workloads
run in the existing Kind containers. This is process isolation, not a disposable
filesystem or a security boundary against untrusted code. Missing namespace or
pidfd support refuses before cluster allocation. `--check` performs only the
read-only prerequisites and retains its own summary, without running journeys.

## Generated contracts and upgrading

All Abra-owned enrollment, gateway, worker, renewal and acceptance code uses
TypeScript. Upstream LiteLLM and Basic Memory retain their Python dependencies;
the explicit LiteLLM login command executes its upstream authenticator in its
container. Building `fs-ext` still uses node-gyp and its Python prerequisite.
Abra ships no Python implementation, test or copied private-state executable.

AX message schemas and the service client are committed Protobuf-ES output from
the pinned descriptor and imports. Run `pnpm ax:generate` deliberately after
reviewing a descriptor/toolchain change. `pnpm ax:generate:check` regenerates into
temporary state, works offline and fails on changed, missing or extra output.
It is required by `pnpm check` and CI. See the [descriptor documentation](../../packages/ax/src/protocol/README.md).

The cutover requires intent v3, qualification v4 and application enrollment v2.
Old receipts cannot authorize active execution. Quiesce and explicitly retire
selected old Tasks through the administrator's native AX interface, keeping their
custody/history evidence. Export the current gateway before maintenance; preserve
its login, keys, TLS, backups and unrelated resources. Enroll into a **new private
controller directory** and qualify it before creating fresh work. Never rewrite
old receipt versions, infer ownership from names or delete old state on startup.
Existing private-state Python files remain historical bytes and are not executed.

A new private directory does not adopt application resources from enrollment v1.
For the clean cutover, use a fresh stock AX-local installation and its own private
kubeconfig, restore the selected current gateway export there, and set that
installation's cluster/context/administrator path in a fresh plan. Run enrollment
and qualification against its new controller directory, then select that coding
environment. Preserve the old installation and evidence; keep its old gateway
writer quiesced after transfer. This preserves unrelated resources without
inventing authority from an old receipt. Reusing the old installation instead
requires deliberate administrator cleanup of the selected old application
resources and references after verifying their ownership and unrelated dependents;
there is no automatic namespace reset or profile adoption.

Final source-bound scenario results, original timeout/interruption disposition,
explicit recovery and owned cleanup are retained in the [verification record](evidence/ax-local/README.md#final-source-verification).
