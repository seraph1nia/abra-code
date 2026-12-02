# Team workspace verification

## Native collaboration

On 2 December 2026, two dedicated OpenCode services and the Compose Dex profile ran on loopback. Each controller had a fresh account and private home. Neither controller had model credentials, an AX registration or a worker assignment.

1. Start the [pilot](../../examples/team-web/README.md) with fresh homes. Open one browser profile for Alice and a second for Bob. Sign in as Alice and submit `Payments pilot: reconcile the sample invoice.` in chat.
2. Seed a work item in the Payments graph using the fixture below. Copy its returned issue ID. This supplies the work item for the access check without requiring a model to create it.
3. Sign in as Bob. The account header showed `Bob · Payments`, the conversation contained Alice’s message, and the work search returned `Payments sample invoice`. Bob submitted `Bob will follow up on the sample invoice.` After restarting both controllers and the web process, Bob could read the persisted conversation and issue.
4. In Alice’s tab, enter `Private unsent Payments draft`, sign out and sign in as Carol. The header showed `Carol · Search`. The same work search completed without the Payments issue. Opening `/api/work/overview?issue_id=<copied-id>` returned HTTP 404. The Payments messages and unsent draft were absent. Reload and Back did not restore them.

Run the following from the repository root to reproduce the disposable work item in step 2.

```sh
(cd packages/runtime && node --import tsx --input-type=module <<'JS'
import { resolve } from 'node:path';
import { Effect } from 'effect';
import { openWorkGraph } from './src/work/graph.ts';
import { goal } from './tests/helpers/work-goal.ts';
const work_database = resolve('../../.abracode/team-pilot/payments/.abracode/work.sqlite');
const id = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
  const graph = yield* openWorkGraph({ work_database });
  const issue = yield* graph.create({ ...goal('payments-pilot'), title: 'Payments sample invoice' });
  return issue.id;
})));
console.log(id);
JS
)
```

## Session and preview lifetime

The browser test starts its own Compose project with a disposable TLS certificate, issuer port, callback port, and account database. It can run alongside the manual pilot.

```sh
pnpm web:build
ABRACODE_TEST_DEX=1 pnpm test:one packages/runtime/tests/extended/team-dex.test.ts
```

Chrome signed Alice and Bob into the same preview through the production HTTP and WebSocket gateway. The test used a disposable guest server and a controlled worker connection. The guest received its application cookie on HTTP and WebSocket traffic. A neighboring preview received none of that cookie. Alice’s socket closed on logout while Bob’s stayed connected. A signed-out browser and Carol both received HTTP 403 at the copied preview address. Removing Bob’s Dex group and restarting Dex denied his next login. Advancing his existing session to its deadline closed his socket and denied new requests.

Bob opened Alice’s copied Payments issue link in a fresh tab. The selected Diff view, query, and fragment survived reload. The restored Alice tab cleared her draft and selection after Carol signed in. Back showed Carol’s workspace, and her Search returned no Payments task.

The test checks the actual cookie attributes, browser storage, console, Dex logs and guest request headers for exposed Abra credentials or signed provider tokens. The focused integration tests also cover invalid OIDC exchanges, both callback site classifications, wrong-team approvals and reports, and raw stream revocation. Live worker provisioning has a separate [native AX verification recipe](sandbox-previews.md).

## Controller and listener boundaries

The controller tests use alternate YAML, reject foreign or aliased resources before startup and before registering a mixed batch, and compare live controller identities after reconnect. The listener test uses independent web processes and covers competing launches, partial ownership cleanup, logout across workspace and preview streams, and succession after normal exit and SIGKILL.

```sh
pnpm test:one packages/runtime/tests/integration/team-controller.test.ts \
  packages/runtime/tests/integration/team-listener.test.ts \
  packages/runtime/tests/integration/preview-gateway.test.ts

ABRACODE_TEST_BM=/absolute/path/to/venv/bin/bm \
  pnpm test:one packages/runtime/tests/integration/team-controller.test.ts -t 'team memory'
```

The memory test publishes a note through Payments with Basic Memory 1.0.0, restarts both controllers, and checks that Bob can find and read the note while Carol’s Search and direct read reveal none of its contents.

## Verification results

- `pnpm check` passed.
- `pnpm test:all` passed across 181 files with 794 tests passed and 3 skipped.
- The focused run with Basic Memory 1.0.0 passed all 38 tests, including the opt-in memory scenarios.
- The disposable Dex journey and single-operator browser preview each passed.
