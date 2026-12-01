# Local Substrate sandbox

> Historical raw Substrate verification at `49066c9`. Current development and acceptance use [AX-native execution](ax-native-execution.md). The direct worker publisher, Skaffold hook and hand-written native probes below are preserved in that Git revision and have been replaced by the AX installer and shared native test suite.

Use a dedicated Linux Docker daemon or a Linux Docker host with cgroup v2, an overlay-compatible local volume driver, Git, Bash, flock, jq, Go, kubectl and k3d. The bootstrap was exercised with Docker 29.10.1, Go 1.27.4, kubectl 1.37.2 and k3d 5.9.0. The development loop uses Skaffold 2.25.0 and Docker Buildx. The first install needs network access to GitHub, image registries and the gVisor release bucket.

## Bootstrap and health

From the checkout, choose a new cluster name and private directory. Keep the directory outside the repository.

```sh
name=abra-fix
state=$(mktemp -d)
scripts/sandbox/bootstrap.sh "$name" "$state"
scripts/sandbox/bootstrap.sh "$name" "$state"
```

Bootstrap pins the single k3s server to 1.36.6 and Substrate to v1.0.1 at commit `20778a6dbb01f13024642851bb592bf67c9fec05`. It uses the upstream local installation profile for PostgreSQL, RustFS and the certificate signers. The server provides a Docker volume for the worker's overlay upper directories. Actor filesystems live inside gVisor. A repeated bootstrap verifies the cluster UID, waits for the backing stores and checks for one active gVisor worker. It also renews the eight-hour Kubernetes and Substrate tokens and copies the current controller certificate. The worker template reserves the pool's full two CPUs.

```sh
kubectl --kubeconfig "$state/client/kubeconfig" -n abra-client port-forward \
  --address=127.0.0.1 pod/controller-tunnel 18443:8443 18444:8444 18445:8445
```

In another shell, use the controller identity for the API and its client certificate for actor HTTP requests. Abra uses port 18443 for the Substrate API and port 18444 for UID-checked actor tunnels. Port 18445 serves the standalone HTTP lost-reply probe. On an existing cluster, rerun bootstrap and point the port forward at the new controller-tunnel pod. The API verifies the bearer token, and the router verifies the controller's SPIFFE identity. The controller can manage actors in the `abra-lightweight` atespace. Bootstrap retains the cluster administrator's credentials under `admin/`.

```sh
"$state/bin/kubectl-ate" --kubeconfig "$state/client/kubeconfig" \
  --endpoint 127.0.0.1:18443 --token-file "$state/client/api.token" \
  get atespace abra-lightweight
kubectl --kubeconfig "$state/client/kubeconfig" auth can-i get secrets -n ate-system
```

The first command should return the atespace. The second should print `no`.

## Explicit teardown

Stop the task's port forwards and watch process. After exporting any desired evidence, delete the named disposable cluster and its worker volume. Removing the private state directory discards its administrative and client credentials.

```sh
KUBECONFIG="$state/admin/kubeconfig" k3d cluster delete "$name"
docker volume rm "abra-$name-ate"
```

## Deploy and watch the worker

With the controller route running, expose the private image registry on loopback using the publisher identity.

```sh
kubectl --kubeconfig "$state/publisher/kubeconfig" -n ate-system port-forward \
  --address=127.0.0.1 pod/abra-registry-0 15082:5000
```

From a shell with Skaffold and Docker on PATH, use the same absolute state directory.

```sh
cd scripts/sandbox
export ABRA_SANDBOX_STATE="$state" KUBECONFIG="$state/publisher/kubeconfig"
args=(-p lightweight --default-repo=localhost:15082 --insecure-registry=localhost:15082 --digest-source=local --status-check=false --tail=false)
skaffold run "${args[@]}"
skaffold dev "${args[@]}"
```

The deploy hook reads the rendered image digest, creates an immutable template through the authenticated Substrate API, and waits for its golden tag. A golden build needs the worker slot. Suspending an active task releases it. Ctrl+C stops the watch and cleans its build ConfigMap. The API retains the templates and actors. The registry, its image volume and the platform are owned by bootstrap.

## Reproduce the lost-reply probe

With the controller port forward running and the worker slot free, pass the template name printed by the deploy hook. The probe requires Node.js, OpenSSL, and the administrator credentials for provisioning the fixture provider. It prints a JSON record containing the recovered identities and edit count, then removes its actor, template and provider namespace.

```sh
scripts/sandbox/proof/reconnect.sh "$state" worker-75c1d567df9a89113d12e0a5cbef1dee9a9892ad71771d38
```

A personal `abracode.yaml` repository declaration can capture the selected template for new lightweight claims. Use the private bootstrap path and the deployed template name. Task execution requires Substrate. New issues capture the pinned environment and ordered checks when claimed. Declare any repository installation commands under `coding_execution.setup` so each clean actor can reproduce the environment. Configure a worker model and at least one verification command for the repository.

```yaml
repositories:
  - id: parser
    path: /work/parser
    verification:
      - ["node", "--test"]
    coding_execution:
      mode: substrate
      state_directory: /private/abra-fix
      template: worker-75c1d567df9a89113d12e0a5cbef1dee9a9892ad71771d38
```

## Live evidence

On November 28, 2026, the k3d cluster `abra-sandbox-fix` ran OpenCode 2.3.0 on gVisor v7. The initial worker registration succeeded even when an actor could not mount its overlay upper directory. Repeating the actor boot with a Docker volume at `/var/lib/ate` produced a golden snapshot. Re-bootstrap kept the `abra-lightweight` atespace UID `c56c93b7-100c-4df1-92bd-3a734b1feca8`. A controller token read that atespace, received `PermissionDenied` for global worker listing, and lacked Kubernetes Secret access.

Skaffold deployed an image with digest `sha256:75c1d567df9a89113d12e0a5cbef1dee9a9892ad71771d38283b14bc0133ace5`. Adding a label to the disposable Dockerfile during watch produced `sha256:41c1565ccceb81db84cf75ecf938d63fffe41f6a113107ade615e0b23554f31d` and golden tag `7144f87b-09b1-4854-a4b4-0daf0e72f6c8`. After stopping the watch, `revision-one` resumed from its original `87a5e070…` image, and the new `revision-two` actor selected `41c1565c…`.

The reconnect probe used a fresh fixture actor on that second image, a service-account-free deterministic provider pod, a single-host HTTP egress rule, router mTLS and a disposable OpenCode password. The client retained the actor UID, session, prompt ID and assignment before submitting, discarded the HTTP 200 response before reading its body and exited. A separate process suspended and resumed the actor. A fresh client read the original session, empty inbox and consumed message history without resubmission.

| Observation          | Retained value                                                   |
| -------------------- | ---------------------------------------------------------------- |
| Actor UID            | `5f2ec19e-4a70-411e-af69-dd88f17693d5`                           |
| OpenCode session     | `ses_ddd0607f6ffeQLIxjsfMdcNVSi`                                 |
| Consumed prompt      | `msg_b42645c091d644e822fa13ef8911`                               |
| Independent provider | One initial assignment and one continuation with the tool result |
| Edit after resume    | One successful shell append, file contents `edit\n`              |

## Use a ChatGPT login through the Compose gateway

Run the following from this checkout with Docker Compose, OpenSSL, Python 3 and kubectl. The underlying model defaults to `chatgpt/gpt-6.1-sol`. To choose another model available to your ChatGPT account, set `ABRA_CHATGPT_MODEL` before the first setup.

```sh
scripts/sandbox/gateway/manage.sh login
scripts/sandbox/gateway/manage.sh up
scripts/sandbox/gateway/manage.sh connect "$state"
```

Complete the printed OpenAI device sign-in in your browser. LiteLLM 1.111.0 keeps the renewable login in a writable Docker volume. PostgreSQL stores the virtual keys. Both belong to the dedicated `abracode-llm` Compose project. The management endpoint binds to `https://127.0.0.1:14000`. Its CA and private management configuration live under `${XDG_STATE_HOME:-$HOME/.local/state}/abracode/llm-gateway`. [LiteLLM ChatGPT provider](https://docs.litellm.ai/docs/providers/chatgpt#sign-in-before-starting-the-proxy)

Run `connect` after bootstrapping the named cluster and before starting the controller and registry port forwards. It joins the k3d node to the private Compose network, maps a Kubernetes Service to the gateway and creates a model-scoped worker key in the sandbox's private `client/provider.json`. Apply workers trust the gateway's public CA and reach `https://litellm.abra-client.svc.cluster.local/v1` through the Substrate HTTPS egress policy. The verifier receives an empty provider configuration. Reconnecting reuses the worker key. When retiring a sandbox permanently, revoke its virtual key in LiteLLM. If the sandbox already has a different provider configuration, the command reports the conflict.

Select the gateway for a sandboxed lightweight issue with this task dispatch:

```yaml
dispatch:
  apply:
    model: { providerID: abra-gateway, id: abra-apply }
```

To exercise a real model turn, select the worker template printed by Skaffold and run the native parser fixture. This sends the synthetic parser task to your ChatGPT subscription. The fixture checks the returned edit, runs verification in the clean actor and preserves the branch in its disposable repository.

```sh
ABRA_SANDBOX_STATE="$state" ABRA_WORKER_TEMPLATE="$template" \
ABRACODE_TEST_EVIDENCE_DIR="$(mktemp -d)" ABRACODE_TEST_JOURNEY=sandbox-gateway \
pnpm test:one packages/runtime/tests/extended/native.test.ts
```

To stop the gateway and retain the login and virtual keys, run `docker compose -p abracode-llm --profile gateway stop litellm litellm-db`. Restart with `manage.sh up`. The private bridge defaults to `172.29.241.0/24` with the proxy at `172.29.241.2`. For a conflicting local subnet, set `ABRA_GATEWAY_SUBNET` and `ABRA_GATEWAY_IP` together before first startup.

## Run the AbraCode parser journey

Use the project worker image built from this checkout. It includes the native Apply skills and four reporting tools. The controller initiates the connection and binds it to one actor, generation, session and prompt. Worker calls use the same controller handlers as local Apply. The controller holds the API token, mTLS key and the private `client/actor.key` created by bootstrap. A verifier runs the captured checks on a clean checkout of the adopted commit.

For a developer-configured model, put the actor's dedicated OpenCode provider declaration under `providers` in the private `$state/client/provider.json`. Set `tls_hostnames` to the HTTPS model hosts on port 443. Use `hostnames` for HTTP endpoints on port 80, such as the cluster-local fixture. Each Apply actor receives these provider settings. Use credentials scoped to that model. Verification actors use an empty provider configuration. The parser fixture supplies its own cluster-local provider and requires the private provider configuration path to be unused.

With the controller port forward open and the worker slot free, run the opt-in journey. Set `ABRA_API_PORT` and `ABRA_ROUTER_PORT` when forwarding to different loopback ports. Use a fresh directory for retained evidence.

```sh
export ABRACODE_TEST_EVIDENCE_DIR="$(mktemp -d)"
scripts/sandbox/proof/parser.sh "$state" "$template"
```

The fixture creates a failing decimal-parser test and starts an ordinary lightweight issue with repository-configured approval and branch delivery. The disposable controller stalls immediately after native prompt acceptance. The harness restarts it, verifies the recovered prompt and checks the provider's assignment and edit counts. It checks the historical Work diff, passing verification, independent Review fingerprint, fixture branch and retirement of both actors and the worktree. A second issue pauses during active Apply. Its actor becomes unreachable and Work retains the writer reservation until a reconnected controller confirms the stop.

The November 28 product run recovered the original admission, made one parser edit, and delivered the adopted commit. The parser check exited 1 at baseline and 0 in the clean verifier. Management tools were absent from the provider-visible Apply tool inventory. The interrupted issue retained an admitted writer while the stop was requested, then released the reservation on confirmation. `native-engineering.json` records the candidate, recovered prompt, command result, historical diff, Review and cleanup. Routine tests exercise adoption interruption, scope mismatches, evidence ownership, verifier mutation, deadlines and duplicate reports without a cluster.

The final run delivered `6ba3d36b8d99b5f84b41427b1b334e5e2ee2ec61` to `work/abra-6ea591c5-269d-4a5b-9359-fbead1bc6d4e`. Work retained the parser patch after retirement. Independent Review recorded fingerprint `5169cdb2e68fd881495886bf27be90d1d2f7df816af6863bba31b6835f32d124`, which matched the controller's verification receipt.

## Reuse an issue workspace

Set `coding_execution` in the repository configuration or `abra_project_onboard` input to opt newly claimed full OpenSpec and lightweight coding issues into a shared actor. Set a model reachable from the actor for each coding role. The gateway example uses the existing model alias for all three.

```yaml
coding_execution:
  mode: substrate
  state_directory: /absolute/path/to/private/sandbox-state
  template: worker-<48-character-image-digest-prefix>
dispatch:
  explore: { model: { providerID: abra-gateway, id: abra-apply } }
  apply: { model: { providerID: abra-gateway, id: abra-apply } }
  review: { model: { providerID: abra-gateway, id: abra-apply } }
```

The local AbraCode plugin calls the upstream `kubectl-ate` client for actor lifecycle operations. It uses the native OpenCode HTTP client through the Substrate mTLS router for sessions, prompts and plugin RPCs. The actor stores worker calls until the controller polls, validates the assigned session and returns a response. LLM traffic uses the configured model gateway.

The worker image includes Git, Node, npm, pnpm, OpenSpec and OpenCode. The controller transfers a Git bundle containing history reachable from the selected commit. The actor checks out a detached HEAD in `/workspace` with a local commit identity. Apply can inspect history, diff, branch and commit without an origin or a GitHub token. The controller retains remote access and publishes through the configured delivery policy. Each transfer is capped at 64 MiB. The bundle contains committed Git objects. Private submodule repositories, LFS payloads, untracked host files and dependency stores require separate provisioning. Bake required offline dependencies and system tools into the pinned image for reproducible checks. Dependencies installed in the issue workspace can survive a role change; the independent verifier starts from its own image and the adopted commit.

The image also includes `agent-browser` 0.43.0, Debian Chromium and its system libraries, Liberation fonts and Noto color emoji. `AGENT_BROWSER_EXECUTABLE_PATH=/usr/bin/chromium` selects the baked browser without a runtime download. Use the assigned named browser session and close it after verification. Repository Playwright tests retain their own Playwright dependency; to reuse this Chromium, configure `use.launchOptions.executablePath` (or `chromium.launch({ executablePath })`) from `process.env.AGENT_BROWSER_EXECUTABLE_PATH`. Playwright does not read that variable automatically. Tests requiring Playwright's matched browser build must provision it separately. Chromium's Debian version is resolved at image build time and retained by the immutable worker image digest; rebuild and select the new template to update existing deployments.

Explore and Apply use separate sessions on the issue actor. The controller retains the issue base, the plan tree and the submitted candidate in its bare Git repository. Verification and Review receive independent actors initialized from the submitted commit. Review receives read-only role permissions. The controller records the review session and fingerprint and publishes the reviewed commit. A separate approval governs merging.

A repository can declare ordered setup commands under `coding_execution.setup`, using the same argv, environment and deadline format as verification. Abra runs them when preparing a new issue, verifier or Review actor. The verifier records the setup command outcomes in its assigned mailbox before checking the candidate. The writer retains ignored dependencies across Explore and Apply. A setup command that changes tracked content, leaves unignored files, or exits unsuccessfully blocks admission.

The Diff tab labels its source. While an assignment runs, Abra requests the native workspace diff against the issue base with untracked files included. If the actor's OpenCode instance returns an empty workspace comparison, the worker verifies it against a private Git index. The session comparison uses the native session diff. During suspension or disconnection the tab can show the last retained observation and its time. Candidate and delivered views read retained Git objects.

Run the opt-in full OpenSpec fixture with the same environment as the parser journey, setting `ABRACODE_TEST_JOURNEY=sandbox-issue`.

For direct private HTTPS reads, upstream Substrate can replace a placeholder authorization header at its egress gateway. This requires a credential provider, an actor-authorized policy and gateway CA trust. The bundle workflow operates without this configuration. [Substrate egress credential injection](https://ate.dev/docs/guides/egress-credential-injection/)

The full OpenSpec parser journey on 2026-11-28 used three distinct native session IDs on actor `17ccb3c0-27fc-46de-96b2-3861243a4c5d`. Verifier `41af4bc4-0786-4f65-afb9-a374787cf254` ran `node parser.test.mjs` on candidate `39a9e2ee6becc0c3a11eb5e762e33b9ded65c5b0` with exit 0. Review passed against the verified fingerprint, the delivered branch contained that commit, and the fixture confirmed retirement of both actors. The evidence file is `native-engineering.json` in the requested evidence directory.

[One-time reset of disposable Abra work](actor-work-reset.md)

## Worker sandbox freedom

Fresh Explore, Apply, Review and Research admissions can use native shell commands for in-scope investigation, documented workspace dependency preparation, tests and temporary fixtures. Explicit profile denials still apply. Keep source-changing non-Apply experiments in separate scratch copies; ignored dependency caches and build output may stay in the assigned checkout. Explore retains its source HEAD and assigned-change delta. Apply local commits must descend from the assigned base.

Review and Research new-report acceptance validates actual actor HEAD, index and tracked/unignored content; restoring working bytes without clearing staged changes is still dirty. Dirty files remain preserved for deliberate repair. Local Review tests do not replace the clean verifier receipt. Current guards permit native edits through contained symlinks while keeping escaping/protected paths and strict evidence capture refused. Guard-version admission and policy compatibility prevent silent updates of older actors and captures. See [sandbox guard verification](sandbox-guards.md) for proof and recovery.
