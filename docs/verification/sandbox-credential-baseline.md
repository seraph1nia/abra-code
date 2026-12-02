# Sandbox controller credential refresh

Historical direct-platform issuer evidence. Current setup and scoped native renewal use [AX local operation](ax-native-execution.md). The retained seven concurrency/expiry/outage regressions now exercise the native renewal helper; the old bootstrap and publisher authority below are retired.

The change is limited to refreshing existing controller credentials on demand.
Bootstrap installs one helper (retired source `scripts/sandbox/credentials.py`, available in Git history). Before an
authenticated operation or a new connection, the runtime asks it to ensure the
existing credentials are current. There is no maintenance daemon.

The helper uses the existing private admin context to issue the controller
Kubernetes token, Substrate API audience token and publisher token. It copies
`client.pem` and `ca.pem` from the native `controller-tunnel` pod. It preserves
cluster, Docker container and service-account UIDs and keeps admin authentication
out of generated client kubeconfigs. No issuer or CA is created or rotated.

Concurrent refreshes share a file lock. Candidates are validated before
publication; each file is replaced atomically and expiry metadata is written
last. The client certificate and its private key stay in the same atomic
`client.pem` bundle. `ca.pem` is the independent service-DNS server trust, rather
than the client certificate's issuer. Interrupted refresh can retry with the
same enrolled principals. New connections read the current files.

Renewal starts up to 30 minutes before the earliest leaf expiry. Transient
failures retain valid files and back off from ten seconds to five minutes.
Expired files block new authenticated operations. Runtime health caching is
bounded to 15 seconds. Identity changes block adoption. Health contains safe
identity, expiry and retry metadata, with no tokens or private keys.

## Baseline and verification

On 2026-11-29 the original copied tokens had expired after eight hours, and the
copied router certificate had expired after 24 hours. The protected platform
context still authenticated the original cluster UID
`d0cb473a-68ec-4dfb-b948-d11b01615279`. Refresh through that authority restored
scoped tokens and native router files; read-only runtime observation succeeded.
Earlier evidence is retained at
`/tmp/abra-credential-evidence/controller-refresh.json`.

The reduced helper was then tested on disposable cluster UID
`dc05f91f-36d4-4322-b9dd-04a1ec2a5202`. With expired local metadata and deliberately
stale local credential files, a read-only runtime call automatically refreshed
the files and listed actors successfully. Health changed from `waiting` to
`healthy`; no actor was created, resumed or prompted, and no daemon was used.
Evidence: `/tmp/abra-credential-evidence/controller-refresh-minimal.json`.

The reduced helper's regressions cover concurrent refresh, expiry, invalid
scope/key candidates, issuer outages and backoff, missing files, identity
mismatch and process interruption. The runtime regression retains its credential
owner while changing the files and verifies the next connection identity uses
the new bytes. Existing assignment tests cover retained client ownership.

```sh
pnpm test:one packages/runtime/tests/integration/sandbox-credentials.test.ts \
  packages/runtime/tests/unit/sandbox-credentials.test.ts \
  packages/runtime/tests/unit/assignment-connection.test.ts
```

Bootstrap enrolls a sandbox once. An existing sandbox can install the helper
in its own `bin/abra-credentials` and run `enroll STATE CLUSTER_NAME` using its
existing private admin context. Ordinary use calls `ensure STATE` automatically;
`status STATE` exposes safe health. No worker prompt or actor lifecycle mutation
is part of refresh. Native actor egress and gateway operation remain unchanged.

Final verification passed: `pnpm check` and `pnpm test:all` (137 files,
582 tests passed, 2 existing skips). The disposable cluster, owned forwards,
watcher prototype, test state and owned volume were removed.
