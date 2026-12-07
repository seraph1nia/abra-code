# Remove obsolete AbraCode runtime formats

## Outcome

The installation, controller, worker and web workspace use the formats their current writers produce. Users can start with current configuration and fresh storage. Unsupported records cannot grant authority or cause a retry to repeat an external action.

## Scope and choices

Audit shipped packages, scripts, installers, routes, configuration, tools, stored records, tests and active operator guidance for old-only readers, writers, aliases, inferred defaults, migrations and compatibility journeys. Remove the obsolete paths and point every current caller at its owning contract. Preserve stored user data. Reject an incompatible receipt before writing or contacting an external system. Reconcile a bound current receipt by observing the provider after a lost reply. Continue to enforce current provider capabilities and protective checks for foreign resources.

- Examine [publication heads](../../../packages/runtime/src/web/surface-publications.ts), review and report records, transcripts and worker captures for alternate read shapes.
- Trace [schema revision selection](../../../packages/runtime/src/openspec/adapter.ts), [configuration](../../../packages/runtime/src/config/contracts.ts) and [project onboarding](../../../packages/runtime/src/opencode/tools/project.ts) through their current writers.
- Verify [browser assignments](../../../packages/contracts/src/workflow/worker-report.ts) and controller evidence accept only the captured current binding. Check both fresh project setup and a reused worker. Retain the source-tree and checkpoint authorization gates.
- The [campaign retirement](../2026-12-07-retire-campaigns-and-shared-team-hosting/proposal.md) removes the pilot format on fresh graphs and protects earlier work databases from mutation.
- The [collection cleanup](../consolidate-work-inbox-and-idea-rules/proposal.md) covers the work database, Ideas references, and operator Inbox.

## Acceptance

A fresh installation can configure, onboard, execute and reopen work, publish and read an immutable revision, and recover a current lost reply. Unsupported inputs are rejected or absent from discovery. No old-only reader substitutes state, copies data, replays a side effect, or adopts external resources.

## Capabilities

- [Current runtime formats](specs/current-runtime-formats/spec.md) defines the repository-wide cutover and recovery boundaries.
