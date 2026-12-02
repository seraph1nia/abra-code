# Connect Abra to enrolled cluster endpoints and give AX a package owner

## Outcome

The host controller connects directly to three private destinations enrolled for one installation: AX gRPC, the Substrate API and the actor router. Routine execution needs zero Kubernetes port-forwards, including after restart or certificate renewal. Operator enrollment owns the routes. Abra keeps issue state, approvals, assignments and retirement decisions.

## Scope and choices

- Enroll and qualify host-reachable addresses, expected peer identities and trust references on stock AX local. Authenticate the controller with mTLS at the AX entry point, restrict backend ingress to the authorized entry point, and preserve Substrate authentication and CONNECT semantics end to end. AX supports an explicit server address but serves plaintext internally. Prove the route on the pinned Linux/Kind release before cutting over. [Upstream client](https://github.com/google/ax/blob/f4fe6429d4c07442cfefda27ce0d1d9f9aed5868/client/client.go#L48-L105) · [Native constraints](../../../docs/supported-apis.md) · [Current isolation](../../../packages/runtime/src/operator/ax/enrollment-grants.ts)
- Replace both routine forward owners, remove routine port-forward grants and retain scoped identity checks and renewal. Port-only configurations require explicit same-installation enrollment and qualification. Preserve retained Task identities and work through cutover. Temporary operator bootstrap and upstream Studio remain separate. This supersedes the [proposed forward-reopening scenario](../manage-sandbox-credential-lifecycles/specs/sandbox-controller-credentials/spec.md). [AX route](../../../packages/runtime/src/sandbox/ax-local.ts) · [Substrate route](../../../packages/runtime/src/sandbox/native-endpoints.ts)
- Extract private `packages/ax` for the pinned client, typed Task operations and custody checks. Keep deployment and Kubernetes administration with operator tooling. Preserve the controller’s [execution](../../../packages/runtime/src/workflow/coding-execution.ts) and [observation](../../../packages/runtime/src/workflow/sandbox-observation.ts) interfaces. Scope temporary Task resume through confirmed suspension. Decode external commit and tree IDs at the Git read.
- Move reusable portable rendering to `packages/report-renderer`, captured-message text to a pure contracts module, and agent preparation, native tools and catalog construction into named modules behind existing authoring exports. Colocate browser-only tests with the web app. [Renderer coupling](../../../packages/runtime/src/reporting/renderer-shell.ts) · [Capture format](../../../packages/contracts/src/web/workspace-wire.ts) · [Agent root](../../../packages/agents/src/index.ts)

For the first deployment, qualify a private host route on the existing Linux Kind network. Service DNS alone cannot establish host reachability. Test the smallest enrollment-owned exposure that supports HTTP/2 gRPC and the router’s bidirectional CONNECT. Keep native TLS identity and token renewal independent of forwarding; the existing tunnel pod also supplies projected credentials. The supported deployment is a dedicated trusted local cluster. Native maintenance uses an explicit isolated window: quiesce Abra, exclude unrelated workloads and clients before recovery, restore restrictive ingress, run negative access probes and requalify before reopening. The operator owns this window. Native recovery can temporarily restore broader ingress defaults. [Credential source](../../../scripts/sandbox/client.yaml) · [Native recovery evidence](../../../docs/supported-apis.md#ax-coding-execution-v040-rc2)

## Acceptance

1. A disposable host controller qualifies, runs, previews, verifies and retires work with routine port-forward permission denied. Restart and rotation retain identity. An unavailable or foreign peer produces a typed failure before mutation. Workers and unrelated clients cannot reach the AX control plane.
2. Interrupt archive recovery during resume. The original Task is confirmed stopped, or custody is retained for reconciliation with deletion blocked. Malformed successful Git output produces a typed failure.
3. Qualification and execution consume the same AX package. Report rendering, retained messages, agent replay and browser cancellation pass through their owning interfaces. Existing public callers and portable artifacts remain usable.

## Capabilities

- Modified [ax-local-operation](specs/ax-local-operation/spec.md), [ax-native-execution](specs/ax-native-execution/spec.md) and [typed-contracts](specs/typed-contracts/spec.md).
- New [workspace-module-ownership](specs/workspace-module-ownership/spec.md).
