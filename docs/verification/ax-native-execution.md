# AX-native execution

Managed workers use AX Tasks bound to a versioned Workspace and Gateway. AX owns
actor creation, shared preparation snapshots, lifecycle and egress grants. The
controller uses AX's pinned public gRPC API through the standard Connect Node
transport and a generated protobuf descriptor. There is one execution implementation.

Substrate remains AX's underlying platform. Abra retains its authenticated CONNECT
transport for the OpenCode service and previews, worker-pool observations, and a
read-only actor-absence check when creation or deletion is ambiguous. The last
check prevents a missing AX database row from hiding a surviving actor after a
partial failure or restore. It cannot create, change or delete resources.

Abra continues to own assignment custody, prompt admission, exact Git source,
repository setup after source import, verification, Review, evidence and delivery.
These are product contracts that AX does not supply.

## Installation and trust boundary

The supported deployment is an isolated AX installation with one trusted
controller. AX lifecycle RPCs address names and have no atomic expected-UID
precondition. Abra checks captured Task and actor UIDs before operations; external
administrators must quiesce managed work before changing resources or restoring
metadata. This does not claim arbitrary multi-controller safety.

The disposable installer is `scripts/sandbox/ax_install.py`, invoked by the
acceptance runner. It pins AX CLI/server/runner to
`f4fe6429d4c07442cfefda27ce0d1d9f9aed5868` (v0.4.0-rc.2), publishes one memory
profile, and creates a Workspace and HTTPS Gateway. Tasks omit `spec.profile`, so
AX can reuse the Workspace's prepared snapshot. The stock ROOTFS profile cannot
preserve a running tool across suspension; memory qualification is required.

Install Substrate's standard Kubernetes credential provider (`name: k8s.io`).
Publish model keys to a namespace allowed by that provider, then declare HTTPS
Gateway `replaceHeaders` effects with `ate-secret://k8s.io/default/NAMESPACE/SECRET/KEY`.
The host's routine identity must not read Kubernetes Secrets or publishing
credentials. It has read-only Substrate access for observations and mTLS ingress,
and scoped Kubernetes forwards to the isolated AX API. Shared profile publishing
uses the administrator identity. No per-worker template is published or retired.

For private HTTPS origins, add their public CA to the owned egress proxy's trust
roots using upstream's init-container pattern. Keep TLS origin validation enabled.
Do not put real model keys into Tasks, Workspaces, profiles or guest configuration.
OpenCode provider settings contain only `apiKey: ax-placeholder`. The installer
copies the selected existing provider profile into its disposable private state;
it never changes the source profile, existing gateway or upstream keys.

The stock OpenCode CLI requires a nonempty Basic-auth value. Its public marker
`ax-native-platform` is protocol compatibility, not caller authentication. The
qualified mTLS CONNECT route authenticates callers; native qualification proves
neighboring Pods and the cleartext route cannot bypass it. Routine worker control
has no per-worker password provisioning or private credential template.

## Configuration and immutable preparation

```yaml
coding_execution:
  mode: ax
  state_directory: /private/qualified-ax-installation
  installation_uid: 00000000-0000-4000-8000-000000000001
  atespace: abra-lightweight
  workspace: abra-workspace-v1
  gateway: abra-model-v1
  access_boundary: isolated-installation
  ax_port: 18446
  preview_port: 3000
```

Offline validation accepts only this authored execution shape. Direct Substrate
configuration and private-template/profile overrides are rejected. Missing worker
configuration cannot launch a controller-host worker. OpenCode's controller-host
session remains the supervisor.

Publish a new Workspace name for a new recipe or shared image. Qualify it, then
change project configuration for future admissions. Existing executions retain
their original declaration and Task/Workspace/Gateway identities and hashes.
Resume refuses edited definitions; it does not silently adopt new defaults.

Workspace setup owns reusable image/tool preparation. Exact local source and
unpublished candidate commits are transferred through the existing Git bundle
RPC, then repository-specific setup runs against that source. This preserves the
source/setup order for writer, command verifier and fresh Review, without a new
source server or premature remote pushes. Workspace preparation never includes
native sessions, user source state or real credentials. Command Tasks receive no
model providers or Gateway unless an explicit verification Gateway is configured.

Qualification receipts live at `STATE/ax/native/WORKSPACE_UID.json` and contain:

```json
{
  "version": 2,
  "ax_revision": "f4fe6429d4c07442cfefda27ce0d1d9f9aed5868",
  "installation_uid": "OBSERVED_AX_NAMESPACE_UUID",
  "atespace": "abra-lightweight",
  "workspace_uid": "OBSERVED_WORKSPACE_UUID",
  "workspace_hash": "SHA256_CANONICAL_WORKSPACE_SPEC",
  "profile_uid": "OBSERVED_SHARED_MEMORY_PROFILE_UUID",
  "profile": "memory",
  "providers": {},
  "workloads": { "writer": true, "commands": true }
}
```

`providers` holds public SDK configuration with placeholders only. Hashes use
canonical JSON with sorted object keys. Qualification belongs to the observed
installation and Workspace version. The bundled installer grants receipts only
to its disposable acceptance fixtures; an operator must qualify its actual image,
setup and access boundary before authorizing a persistent deployment.

## Verification

```sh
pnpm sandbox:acceptance \
  --provider-profile /absolute/private/client/provider.json \
  --evidence /tmp/abra-ax-native-evidence
```

The runner is AX-only. It allocates its own cluster, namespaces, private state,
registry tags, disposable Git repositories and recording forge. It checks final
Task and underlying actor absence, scans retained text for actual credentials,
and removes only resources owned by its marker. Failure evidence remains outside
private state. Never run these journeys against a user remote.

`ax-native-qualification` covers shared Workspace inheritance, independent writes,
HTTPS injection, real upstream-key rotation, verifier egress denial, authenticated
native control, neighboring/direct-route denial and same-name Task replacement.
Gateway grants are copied at Task creation: editing a Gateway does not revoke a
live Task. Confirmed suspension withdraws effective access; other Tasks continue.
The standard provider's cache contributes roughly ten seconds to key refresh.

`ax-operations` covers shared preparation reuse, independent source and writes,
readiness, stock debug denial, neighbor API isolation, command-only execution,
metadata backup/restore and mismatched restored custody. The common native cases
cover prompt continuity, scoped policy, transport, full archives, verifier cleanup,
setup, research, previews, lightweight/full workflows and repair. Sanitized receipts
and the comparison are linked from [the architecture comparison](../design/ax-native-comparison.md).

## Existing installations, recovery and teardown

Old Substrate and dual-backend AX snapshots remain recognized historical formats.
Retained diffs, transcripts, reports and delivery evidence remain readable without
waking workers. Live legacy resources must be drained using their prior runtime
revision (`49066c9` for raw Substrate, `16eeb6b` for the dual adapter). This version
refuses legacy lifecycle management with `LEGACY_RUNTIME_DRAIN`; it never relabels
an old actor as a native Task or supplies a removed backend.

For a lost Create reply, reconcile the original Task name. For a surviving actor
without a Task receipt, preserve custody and repair the partial operation with
administrator evidence. Do not allocate a replacement blindly. A lost Delete
reply is reconciled by observing both original Task and physical actor absence.
Capacity, enrollment and readiness waits retain the original reservation.

Before restore, quiesce writers and preserve AX metadata together with its
underlying platform state, versioned definitions and qualification records. A
metadata-only restore cannot recover missing snapshots. Mismatched Task or actor
UIDs are refused before mutation. After work has been archived and retired,
remove shared Workspaces/Gateways/profile and the owned installation using its
operator tools. Per-worker credential-template cleanup is no longer an Abra step.
