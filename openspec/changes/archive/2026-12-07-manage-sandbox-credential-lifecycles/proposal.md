# Refresh sandbox controller credentials when needed

## Outcome

Opening Abra after sleep or a long task should automatically recover expired
controller tokens and copied router credentials. Reuse the enrolled local
platform authority and Substrate's existing projected certificates.

## Scope

- Install one small refresh helper during sandbox bootstrap. The runtime invokes
  it before authenticated operations and new connections. There is no daemon.
- Refresh the existing controller Kubernetes token, Substrate API token and
  publisher token with their current service accounts and audiences. Copy the
  controller pod's current native router identity and trust files.
- Serialize concurrent refreshes, validate candidates, replace files atomically,
  and publish expiry metadata last. Preserve valid material through transient
  failures with bounded retries. Block changed cluster/account identities.
  Certificate and private key remain one atomic bundle; server trust is an
  independent native file. This requires no credential-generation directory.
- Reopened RPC, stream, preview and Kubernetes forwarding connections read the
  current files. Keep administrative credentials inside the helper.
- Preserve existing lifecycle authority. Refresh never submits a worker prompt,
  resumes an actor or changes pauses, approvals or uncertain outcomes.

The user explicitly reduced this change to routine controller credential refresh
and reconnection. Native actor egress and gateway behavior stay with the existing
Substrate/LiteLLM integration. This change adds no egress migration, grant system,
provider OAuth wrapper, TLS proxy, certificate issuer or cluster-CA recovery.

## Acceptance

A stale local credential set recovers on the next authenticated operation using
the same enrolled cluster and principals. Concurrent callers see complete valid
files. Failed issuance retains last-valid files but expired credentials remain
unavailable. A retained client reads current material on its next connection.
Native validation uses read-only observations and introduces no worker turn.
Focused regressions and the repository's required checks pass.

## Capabilities

- `sandbox-controller-credentials`: on-demand refresh, expiry and identity checks.
- `execution-coordination`: refresh preserves existing execution authority.
- `native-supervision`: routine refresh requires no model diagnostic turn.

Evidence: [controller baseline](../../../docs/verification/sandbox-credential-baseline.md).
