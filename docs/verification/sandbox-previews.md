# Sandbox preview verification

Read [local Substrate setup](sandbox-lightweight.md) and [preview configuration](../sandbox-previews.md).
The native suite requires the pinned worker template, authenticated API and CONNECT
routes, and four free actor slots. It fails with an insufficient-evidence message
when fewer than four ready workers are present. Never substitute four serial apps.

```sh
ABRA_SANDBOX_STATE=/absolute/private/state \
ABRA_WORKER_TEMPLATE=worker-REPLACE_WITH_DEPLOYED_DIGEST \
ABRA_ROUTER_PORT=18444 \
ABRACODE_TEST_EVIDENCE_DIR=/absolute/evidence \
pnpm test:one packages/runtime/tests/extended/sandbox-previews.test.ts
```

The fixture creates four independent actors from the configured immutable worker
template. Each starts the same file-watching Node app on `0.0.0.0:3000`, with a
different identity. The test opens the first app in Abra's iframe and its peers
in the same browser context, checks independent storage/cookies, inspects the
upstream headers for infrastructure identity leakage, edits a file through the
native shell and waits for its real WebSocket update in the iframe. It holds a
completed native CONNECT before the inner app request, pauses through the
production worker owner, releases the connection and checks repeated old-URL
requests without native resumption while another app remains reachable.

Explicit native resume obtains a fresh address. Recreating the preview owner,
then restarting disposable controller processes with the same retained assignment
snapshot, checks listener disposal and new addresses. Retiring and recreating an
actual actor under the same name checks detected UID drift. These processes use
the production `SandboxWorkers` preview owner and validated fixture records;
this journey does not invoke a model or repeat a complete issue/delivery workflow.
The fixture retires its actors/templates and closes its browser, child processes
and listeners. It never pushes to a repository remote.

`native-previews.json`, `native-preview.snapshot.txt` and `native-preview-four.png`
retain the observations. The browser regression in `web-coherence.test.ts` also
captures `sandbox-preview-desktop.png` and `sandbox-preview-mobile.png`, checks
both inspector layouts, scripts/forms, draft preservation, third-party compatible
cookies, parent-domain cookie rejection, frame restrictions/external fallback and
unconfigured/paused states. Gateway regressions cover streams, arbitrary app
methods/body sizes, public authority, malicious routing headers, revocation races
and stalled connections. Workspace HTTP regressions keep report-export isolation
and API guards separate from app traffic.

On 2026-11-29 the native journey passed against Substrate v1.0.1 and worker
`worker-745fd7a512a04b0775b53d207b4b9b529c09a8d5d7aa7a16`, using Chromium 159.
Evidence is retained at `/tmp/abra-preview-evidence`. Three task-owned workers
in `abra-workers/preview-acceptance` augmented the existing single worker. A
task-owned `abra-client/preview-connect-route` TCP bridge and loopback port 28446
isolated the test route from the existing controller forward. Direct kubectl
forwarding to the router proved fragile when a connection reset stopped the
forward; the existing client manifest's TCP-bridge approach avoids that failure.
The old local controller forward targeted router HTTPS 443 rather than CONNECT
8444 and was left unchanged. Test-only pool, bridge and forward are removed
after acceptance; existing suspended actors are preserved.

The earlier ingress probe is reproduced with the same environment using
`packages/runtime/tests/extended/preview-ingress.test.ts`; it records HTTP,
streaming, WebSocket and native reused-CONNECT wake behavior. See
[API evidence](../supported-apis.md#substrate-application-previews-v101) for the
external suspension/recreation race that native ingress cannot exclude atomically.

## Completed checks

The finished change passed `pnpm check`, including package/root type checks,
formatting, lint and both Effect diagnostic projects (zero errors or warnings).
`pnpm test:all` passed all 135 files: 578 tests passed and two were skipped.
The three pinned-native transport files passed four tests with `--maxWorkers=1`.
The focused browser rerun passed four scenarios; the final full run also passed
the report-filter scenario that timed out during the first broad run.

`check.log`, `test-all-final.log`, `browser-recheck.log`, `native-previews.json`
and `cleanup.json` are retained in `/tmp/abra-preview-evidence`. Cleanup confirmed
the test bridge and three-worker pool were removed, the task-owned port forward
was stopped, and only the three original suspended actors remained. Existing
controller/publisher configuration and forwards were preserved.
