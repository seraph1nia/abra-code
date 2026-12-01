# AX execution and persistent setup

AX is Abra's only supported execution layer. AX owns Tasks, lifecycle, shared
Workspace preparation and Gateway binding. Abra owns source import, assignments,
prompt admission, checks, independent Review, approval and delivery evidence.
The supported boundary is one trusted controller on an isolated installation.

## Installation and trust boundary

The checked [release contract](../../packages/runtime/src/sandbox/ax-release.json)
pins AX v0.4.0-rc.2 and Substrate v1.0.1, the protobuf dependency ABI and descriptor
checksum. No version upgrade accompanies this cleanup. Build the upstream AX CLI,
server and runner from that exact revision. Use the existing
[worker image pipeline](../../scripts/sandbox/worker/Dockerfile) and add the pinned
runner using [worker.Dockerfile](../../scripts/sandbox/ax/worker.Dockerfile).
Publish immutable image digests to a registry reachable by the prepared workers.
The [disposable harness](../../scripts/sandbox/ax_install.py) shows these build
commands; its cluster, key and trust preparation is exclusive to its own fixture.

Persistent setup starts with an **already prepared isolated Kubernetes/Substrate
cluster**. The operator supplies its worker pool, atespace, controller ServiceAccount
and [native tunnel](../../scripts/sandbox/client.yaml). The controller's Substrate
access policy must be exactly the viewer binding in
[access-policy.yaml](../../scripts/sandbox/access-policy.yaml), with the intended
atespace substituted. The upstream AX installer grants AX its own platform access.

The platform credential provider must already allow the Gateway's referenced
Secret namespaces. Existing real keys stay there; the setup command never creates,
reads or rotates them. Origin certificates must already be trusted by the shared
HTTPS egress deployment. List custom public-root ConfigMaps in `trust_configmaps`;
they must exist and be mounted by that deployment. Setup reports missing prerequisites
without patching shared trust, replacing the namespace policy or restarting the
credential provider. Public system roots need no additional ConfigMap.

## Publish and enroll

1. Copy [plan.example.json](../../scripts/sandbox/ax/plan.example.json) into a private
   operator directory. Replace paths, immutable images, stable owner ID, atespace,
   profile selector, versioned resource names, public provider settings and Secret
   **references**. Keep the release block unchanged. Keep real keys out of this file.
2. Provide administrator access to the prepared native API and an authenticated
   Kubernetes forward to `service/ax-server:8080` at `ax_endpoint`. On first install,
   start that forward as the AX service becomes available; it is needed before
   Workspace/Gateway publication. Do not expose AX directly to pods or a public port.
3. Run publication, then enroll the routine state directory:

   ```sh
   pnpm ax:setup install /private/operator/ax-plan.json
   mkdir -m 700 /private/abra-ax
   pnpm ax:setup enroll /private/operator/ax-plan.json --state /private/abra-ax
   ```

Publication checks available ownership/definition conflicts before writes, uses
upstream `ax install` for an absent owned deployment, and creates absent versioned
definitions. Repetition reuses matching identities. Foreign ownership or different
recipes under the same name are errors; choose new versioned names and inspect
existing work. An interrupted profile creation without its ownership receipt is an
explicit conflict to investigate. Setup never deletes or adopts arbitrary resources.

Enrollment writes private persistent `coding-execution.json`, public placeholder
`providers.json`, scoped Kubernetes/token-file configuration, native TLS material
and the routine helper. It copies no administrator or publisher credential and
provides no model Secret reads. Renewal uses only this controller's own TokenRequest
and projected tunnel identity; expired or revoked delegation needs operator renewal.
Use a separate operator directory and routine directory. Enrollment can be repeated
for the same ownership; conflicting enrollment is refused. No startup or offline
configuration command performs these operations implicitly.

## Qualify the actual installation

Copy [probes.example.json](../../scripts/sandbox/ax/probes.example.json), using the
same public provider settings as the intended worker. Each request must target an
approved HTTPS origin with a harmless authenticated endpoint and expected status.
For an OpenAI-compatible provider this can be `/v1/models`. The Workspace setup
must write the declared preparation marker under `/opt`; it must exclude native
sessions and credentials from reusable preparation.

```sh
pnpm ax:qualify /private/abra-ax/coding-execution.json /private/operator/probes.json /private/evidence/ax
```

This explicit operator action allocates three owned temporary Tasks against the
actual Workspace/profile and intended writer/verification Gateway selections. It
checks shared preparation with independent writes, authenticated native control,
running-process memory across suspend/resume, approved writer provider requests,
command-worker denial and unauthenticated native route denial. It makes no model
prompt and rotates no provider key. Cleanup is registered before allocation and
runs on handled interruption. Sanitized evidence retains exact probe names and
custody for administrator reconciliation after forced termination or unconfirmed
cleanup. Never delete an unrelated Task to resolve a probe failure.

Only passing probes with confirmed cleanup publish an atomic versioned receipt in
`STATE/ax/native/WORKSPACE_UID.json`. Do not hand-author receipts or reuse a receipt
from another environment. It binds the actual Workspace/profile, both Gateway
specifications and UIDs (including absent verification Gateway), enrolled principal
and named access declarations. Those are controller and renewal Roles/Bindings,
AX API isolation NetworkPolicy, Substrate viewer policy, credential-provider
namespace policy/deployment and applicable public HTTPS trust declarations.
Routine admission compares identities/content using named nonsecret reads. Changed,
recreated or unreadable inputs block new Task allocation. Secret **value** rotation
behind the same approved reference does not invalidate qualification.

Copy `coding-execution.json` as the repository's `coding_execution` YAML declaration,
then run `pnpm config:validate`, `pnpm config:apply` and `pnpm doctor` using the intended
Abra installation. The files survive process restart. Doctor checks setup, authenticated
installation identity, declared resources/access and writer/command qualification
independently. Blockers cause an unsuccessful exit. It allocates no Task, admits no
prompt, resumes nothing and reads no model Secret. Readiness observations are distinct
from provider-request success, which doctor does not test.

## Recovery and compatibility

This greenfield cleanup deliberately rejects old direct-Substrate/private-template
execution records and resources missing AX custody. Ordinary reads preserve their
bytes and report unavailable records; they do not migrate, retarget, read legacy
history or drain old resources. Start with fresh Abra state for the supported
transition. Retiring unsupported external resources remains an explicit administrator
operation. Unrelated supported product record compatibility is unchanged.

Current records retain installation, atespace, Task UID, native actor UID and profile
identity. Same-name replacements, changed launches and inconsistent restores refuse
worker input and lifecycle mutation. Lost create/delete replies are reconciled against
the original Task and physical-absence observations; mutations are never blindly replayed.
Do not discard uncertain custody or preserved evidence to force new work through.

## Native transport and previews

Substrate remains beneath AX. Its authenticated CONNECT route carries OpenCode and
the current writer's declared iframe application port. HTTP, streaming and WebSockets
remain supported. Pause, role handoff and retirement revoke/drain existing preview
traffic before lifecycle transition. Verifiers receive no preview authority, and
opening a stopped preview does not resume a Task. The public Basic-auth protocol
marker is not an authorization secret; platform TLS authenticates the controller.

Ingress addresses actor names rather than atomically fencing UIDs. External
administrators must quiesce work before replacement/suspension. This is a deliberate
single-controller deployment boundary, not multi-controller safety.

## Verification

```sh
pnpm sandbox:acceptance --provider-profile /absolute/private/client/provider.json --check
pnpm sandbox:acceptance --provider-profile /absolute/private/client/provider.json --evidence /tmp/abra-ax-proof
```

The harness owns and cleans its disposable cluster. It uses the same persistent
publisher/enrollment/qualification paths before existing native workflow journeys,
with disposable Git repositories and a recording forge. It never pushes to user
remotes. Source-bound evidence and final owned Task/actor inventory belong outside
private credentials. See the [verification recipe](README.md) for case coverage.
The [earlier comparison](../design/ax-native-comparison.md) and
[adapter evidence](ax-coding-execution.md) describe historical experiments, not
current setup or compatibility promises.
