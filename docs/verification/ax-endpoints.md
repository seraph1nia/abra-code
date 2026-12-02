# Private AX endpoints

The supported deployment is a dedicated trusted Linux AX-local installation.
Enrollment exposes AX gRPC, the Substrate API and actor router through one private
NodePort Service. The host connects to the Kind node's private InternalIP. Set
endpoint_host in the enrollment plan when an operator-provided private address
is required. endpoint_ports defaults to AX 30446, API 30443 and router 30444.

The AX entry requires a controller client certificate and verifies it against the
installation's private endpoint authority. Its plaintext backend accepts ingress
only from the endpoint pods. The native API and router preserve their own TLS
identity and authentication through TCP forwarding. The router retains its
authenticated bidirectional CONNECT protocol.

Enrollment keeps its endpoint CA and serving keys in the private sibling directory
STATE.endpoint-authority. Back it up with operator state. Routine state receives
the AX client certificate/key and public CA under STATE/client. Native
tokens and projected client identity retain their existing scoped renewal.
Re-enrollment renews endpoint certificates when fewer than seven days remain,
preserving the CA and existing resource UIDs. Keep previous private material until
the renewed endpoints have passed verification.

New configuration contains the enrolled URLs and expected TLS server names.
Legacy port-only configuration requires explicit same-installation enrollment and
fresh qualification. Retained work can resolve its transport from that
installation's client/endpoints.json; its Task and assignment identities stay
captured. Qualification binds the endpoint settings, public CA and observed
endpoint definitions.

## Enroll and verify

1. Confirm the selected AX context and installation identity. Quiesce Abra before
   changing routing or performing native maintenance.
2. Run the existing explicit enrollment command with the operator plan and scoped
   controller state. Keep the administrator kubeconfig and endpoint authority
   outside routine state.
3. Run qualification and doctor against the published configuration. Exercise AX,
   native API reads and a streamed router CONNECT.
4. Verify the routine principal cannot create pods/portforward in ax-system
   or abra-client. Probe the entry without a client certificate and probe the
   backend from an unrelated pod and a worker context.
5. Resume managed work only after the qualified routes and negative probes pass.
   A failed handshake, changed installation or expired delegation requires explicit
   diagnosis.

The operator may use temporary bootstrap forwards. Stock Studio retains its
administrator-managed connection path.

This endpoint change supersedes the routine forwarding/reopening scenario in
`manage-sandbox-credential-lifecycles`. Its on-demand scoped token and projected
identity refresh still applies; reconnects now use the enrolled endpoints.

The [verification record](evidence/ax-endpoints/README.md) combines the initial
route, isolation, rotation, expiration and RBAC probes with the completed native
model journeys and real approval-preservation cutover. It retains the original
fixture failures, their corrections and the successful targeted rerun.

## Native maintenance window

Native AX recovery can restore broader stock ingress defaults. The operator owns
an isolated maintenance window on this dedicated installation.

1. Quiesce Abra and all Task writers. Inventory and preserve the original
   installation, Task and actor identities.
2. Exclude unrelated workloads and clients before recovery. Keep access restricted
   to the trusted operator and platform processes throughout the window. If that
   isolation cannot be established, leave the installation quiesced.
3. Perform the upstream native maintenance operation.
4. Restore the enrolled application grants and restrictive AX ingress through
   explicit re-enrollment. Preserve unrelated Studio resources and model keys.
5. Repeat unauthorized-client probes and requalify the same installation.
6. Reopen access and resume Abra only after those checks pass.

Destructive administrator maintenance retains its existing quiescence and custody
requirements.
