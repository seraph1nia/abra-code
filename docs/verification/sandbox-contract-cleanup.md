# Sandbox contract cleanup evidence

Starting revision: `7fc0b21a544fe2def99ffa8e9bc940ea8ceeb072`.
The implementation started with no source changes. Reused baseline: `pnpm check`
passed and `pnpm test:all` passed (137 files, 582 passed, two skipped).
Original local logs: `/tmp/abra-architecture-review-check.log` and
`/tmp/abra-architecture-review-tests.log`. These results describe the starting
revision only; final results are recorded separately below.

## Ownership baseline

| Concern                                | Before                                                            | Current owner and caller                                      |
| -------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------- |
| Workflow gates, prompt identity        | WorkerSessions, PlanningBaselines, CodingChecks                   | Same controllers; coding execution port                       |
| Retained routes, role/session identity | Records plus repeated scans in SandboxWorkers/runtime             | Records plus a read-only assignment resolver                  |
| Preparation, source, writer handoff    | SandboxWorkers.prepare/finishRole                                 | Coding workspace orchestration                                |
| Active native clients and event scopes | SandboxWorkers, AssignmentConnection                              | Assignment connections, report monitor                        |
| Stop/resume/retire                     | SandboxWorkers                                                    | Assignment lifecycle owner                                    |
| Substrate CLI/templates/provider       | Substrate                                                         | Typed infrastructure adapter                                  |
| Credentials and local forwards         | Global SandboxCredentials registry, ControllerRoute exit handlers | Application-scoped access owner; separate material and routes |
| Worker RPC                             | workerChannel plus duplicated checkpoint/candidate schemas        | Canonical contracts and request-action result decoding        |
| Diff and transcript retention          | SandboxWorkers importing web/worker-history                       | Controller evidence owner and native projection               |
| Browser, AG-UI, A2UI                   | Gateway and current native adapters                               | Same presentation adapters consuming observation port         |

Explore and Apply have different session/prompt IDs but share one writer actor.
The completed Explore assignment remains in earlier routes. Apply binds its
previous assignment and reuses the checkout. Repair uses the same writer policy.
Verifier and Review use independent actors initialized from the candidate.
Verifier copies an assignment into a command mailbox; it admits no model session.
Setup retains its own session/prompt-shaped mailbox IDs and also admits no model
session. These IDs are bindings, not proof of native session admission.

Pause first rejects new calls, revokes preview admission and closes observers,
then drains owned calls, attempts final observations, suspends and records pause.
Resume validates the retained native session before clearing pause. Retirement
requires confirmed stops. Stopped history and diffs read retained observations;
immutable candidate/delivered diffs read the controller bare object repository.

The retained transcript is the latest eight-message excerpt, not a complete
archive. CONNECT routes by actor name; pre/post UID checks cannot atomically bind
that name to a UID across concurrent external administration. The stronger
[unsynced routing requirement](../../openspec/changes/simplify-actor-session-routing/specs/execution-coordination/spec.md)
is already unsatisfied. This cleanup preserves guards; it cannot claim that
requirement is fixed. See [pinned API evidence](../supported-apis.md#substrate-application-previews-v101).

## Final ownership and call flows

- `WorkerSessions` retains the preparation/prompt intent and calls `CodingExecution`.
  `CodingWorkspace` provisions/reconciles the actor, saves the route, binds the
  mailbox, transfers source, reloads location and runs setup before native admission.
  Existing prompt IDs and uncertain-admission reconciliation stay in WorkerSessions.
- `sandbox/runtime.ts` dispatches central, resolved-worker and unavailable-managed
  selections once. A validated pre-admission intent without a route is explicitly
  `preparing`: provisioning may recover/create that route, but native dispatch still
  refuses it. `AssignmentResolver` validates retained identity, role and
  generation; `AssignmentConnections` owns clients and rechecks records around
  every owned call. Neither a pooled client nor a lookup ticket grants authority.
  Cached duplicate owners and ambiguous scans refuse selection; unreadable retained
  worker claims refuse central fallback without granting authority from raw data.
- `SandboxReports` coalesces event refreshes and periodic observation of currently
  owned connection scopes. It uses canonical typed poll/capture results and keeps
  extensible answers at the existing JSON boundary. The mailbox/receipt owners
  preserve duplicate report and acknowledgement identities.
- `AssignmentLifecycle` owns stop/resume/retirement. Stop marks the connection as
  stopping, revokes previews, closes event scopes, drains calls, asks
  `SandboxEvidence` for final bounded observations, suspends, then records the
  disposition. The periodic observer follows the live connection owner; it has
  no second registry of historical subscriptions.
- `SandboxAccess` owns per-application credential material and local routes.
  `SandboxCredentials` refreshes material only; `ControllerRoute` owns only a
  newly spawned forward. Native and preview adapters share `actor-tunnel.ts`.
  Closing transport resources never suspends or retires actors. Standalone CLI
  and native probe consumers explicitly close their own access owners.
- Adoption and controller bare Git refs remain in `adoption.ts`; verifier and
  setup stay command-only owners. Neutral Git/plan helpers live in the existing
  agent package under `git-transfer`/`plan-transfer`, with controller-only plan
  retention in `planning-evidence.ts`. The actor OpenSpec adapter intentionally
  reuses the pinned CLI validation implementation.
- `SandboxEvidence` owns diff/history capture and stopped reads. Native message
  projection is in `opencode/worker-history.ts`; pure tool presentation moved out
  of the web adapter directory. Gateway cursor custody, AG-UI, A2UI and chat
  receipt owners retain their original public contracts.

| Measurement                              | Before                                      | After                                                      |
| ---------------------------------------- | ------------------------------------------- | ---------------------------------------------------------- |
| All-purpose worker owner                 | `SandboxWorkers`, 949 lines                 | Deleted                                                    |
| Coding preparation/handoff owner         | Part of the 949-line facade                 | `CodingWorkspace`, 453 lines                               |
| Concrete worker facade imports in source | Workflow/runtime/web dependencies           | None                                                       |
| Workflow escape hatch                    | `Runtime.sandbox`, `WorkerSessions.sandbox` | Coding/observation contracts; no route/client escape hatch |
| Credential/forward lifetime              | Global map and process-exit handlers        | Scoped access owner and explicit close                     |
| Authenticated CONNECT implementations    | Native and preview copies                   | One socket primitive; adapter policies remain separate     |
| Checkpoint/candidate declarations        | Shared protocol plus controller duplicates  | Canonical protocol, request-action narrowing               |
| Sandbox-to-web history dependency        | `web/worker-history.ts`                     | Native projection plus controller evidence                 |

New modules own validation, policy or resources; line count reduction alone is
not the acceptance criterion. No source module touched by this change exceeds
1,000 lines. Retained record validation now preserves ignored nested extensions
so unrelated owned updates do not erase future evidence; persisted formats and
wire identities remain unchanged.

## Verification

Focused ownership/transport/record/wire/Git tests pass. They cover late results,
connection reuse, independent issue progress during drain, observer reconnection,
no observer wake after pause, malformed/unreadable records, foreign candidate
bindings, adoption retry reuse, current/earlier assignments, role compatibility,
renewed TLS material, scoped forward release and cancellation during CONNECT.
The pinned worker plugin imported and constructed under the runtime package's
existing frozen dependency set. `/tmp/abra-cleanup-plugin.log` retains that probe.

Final results on the completed source state:

- `pnpm check`: passed; formatting, typed lint, all workspace TypeScript checks
  and strict Effect diagnostics are clean. Log: `/tmp/abra-cleanup-check.log`.
- `pnpm test:all`: passed, 142 suites, 596 passed and two existing skips
  (598 tests), 105.52 seconds. Log: `/tmp/abra-cleanup-all.log`.
- Strict OpenSpec validation passed with the unchanged behavior-preserving
  `skip_specs` declaration. Log: `/tmp/abra-cleanup-openspec.log`.

- Focused browser interception verification passed. A broad run exposed an
  existing receipt-handler/unroute race: the test now drains in-flight handlers
  with Playwright's `unrouteAll({ behavior: "wait" })`. No product behavior
  changed. The failure is retained at `/tmp/abra-cleanup-all-route-race.log`;
  the focused passing run is `/tmp/abra-cleanup-review-browser.log`.

The source change adds no cloud broker/grant scaffolding, tenant machinery,
storage migration, dependency upgrade or UI redesign. Worker configuration and
public HTTP/RPC shapes retain their existing contracts.

### Native acceptance on 2026-11-30

The repository's ignored `abracode.yaml` supplied the existing deployment values.
Its single worker was occupied, so verification used a separate task-owned k3d
5.9.0 cluster, pinned Substrate v1.0.1 and four workers. The worker image was built
from this checkout using the existing pinned Dockerfile. Native model journeys
used the configured `abra-gateway/abra-apply` alias and their existing ten-minute
per-journey deadlines. Repositories/remotes were disposable local fixtures.

| Native case                                                       | Tests | Result |
| ----------------------------------------------------------------- | ----- | ------ |
| Actor Git/location binding and same-name replacement              | 2     | Passed |
| Preview ingress HTTP, WebSocket and suspension probe              | 1     | Passed |
| Four concurrent same-port previews and lifecycle                  | 1     | Passed |
| Repository setup                                                  | 1     | Passed |
| Lightweight pause/resume/restart, check, Review and delivery      | 1     | Passed |
| Full OpenSpec writer handoff, archive, check, Review and delivery | 1     | Passed |

Evidence root: `/tmp/abra-contract-acceptance-e942743d/evidence`.
`native-summary.json` audits each exit code, matching candidate/check/Review/
delivered heads, distinct writer/verifier/Review identities, removed fixture roots
and absent native child PIDs. Each case retains `command.json`, `result.json` and
`run.log`; product journeys also retain `native-engineering.json` and
`resources.json`. Actor probes retain `actor-git-binding.json` and
`actor-replacement.json`. Preview and journey directories retain screenshots and
snapshots generated by the existing verification fixtures.

The full OpenSpec fixture retained different Explore/Apply sessions on one writer
UID, with independent verification and Review. The lightweight fixture retained
one original prompt across pause/resume and restart, then delivered the exact
verified commit. Both confirmed actor retirement. The API listed zero remaining
fixture actors before cluster deletion.

Native acceptance caught a refactor regression: a valid retained preparation
intent was classified as an invalid missing route before provisioning. The
resolver now distinguishes `preparing`; regression tests prove this permits route
provisioning while still refusing central-server prompt fallback. The initial
failure and successful fixture cleanup remain under `sandbox-gateway-attempt-1`.
The probes also now honor `ABRA_API_PORT` alongside `ABRA_ROUTER_PORT`, and retain
bounded actor/session/prompt identity receipts. Final runs use custom fixture ports
28443/28444 and registry port 25082.

`cleanup.json` and `cluster-cleanup.log` confirm the disposable cluster, actor
volume, fixture image tag and private state were removed, owned forwards are not
live, and all three fixture ports are closed. Only the external evidence and
public fixture tooling remain. No changes were made to the existing shared
cluster or model gateway configuration.

The existing eight-message history excerpt and non-atomic external name/UID race
remain documented limitations. These native passes do not claim that stronger
routing guarantee is satisfied or that retained excerpts are complete archives.
