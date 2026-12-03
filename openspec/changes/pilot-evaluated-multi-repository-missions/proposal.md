# Pilot evaluated multi-repository missions and tenant cells

## Outcome

Give maintainers a working, opt-in demonstration of a staged API/SDK/consumer migration, a mission canvas explaining its actual evidence, and a three-cell isolation trial. A thin evaluation corpus measures correctness, coordination and limitations before deciding which experiments to promote. This follows the [exploration](../../../docs/design/abra-next-level-exploration.md); it introduces no second engine.

## Scope and choices

- Keep OpenCode/AX, Effect/React, one controller and scheduler per cell, and the existing [work/planning authorities](../../../docs/architecture.md). Add campaign membership, stage gates and integration receipts to the owning SQLite graph; issue state and OpenSpec checklists remain authoritative. Individual plan, verification, Review, delivery and retirement gates remain intact.
- Bound this opt-in pilot to three repositories, three stages and at most 32 member issues in one cell. Gate admission and publication preflight on compatibility evidence for exact delivered predecessors; workers use retained campaign bases. Cross-repository observations are not atomic: drift after preflight can leave an actual partial delivery, which is retained and blocks further progression when observed. No distributed merge transaction or automatic compensation is promised.
- Exercise `userId` to `accountId`: expand the API compatibly, migrate SDK/consumer, then remove the legacy field. A predeclared compatibility matrix runs over pinned snapshots in a fresh command-only AX Task, using one composite checkout and no model credentials. This fixture-only composition does not add arbitrary multi-repository worker access. Qualification failure is a blocker, not permission to run on the controller host.
- Start with six versioned evaluation cases and fixed loopback-provider behavior; label these as orchestration evidence. Real-model quality trials are separately opt-in and budgeted. Retain all declared trial outcomes, unavailable measurements and cleanup evidence. Reuse [native/operational fixtures](../../../docs/verification/README.md) and [comparison discipline](../../../docs/verification/comparison.md).
- Make the canvas a stable, read-only view over campaign, issue and checkpoint evidence. Existing Abra/form routes own every action. Preserve drafts, bookmarks, focus and historical evidence. Measure comprehension against the existing work/chat interface.
- Generalize the [two-team installation](../../../packages/runtime/src/web/team-installation.ts) to a bounded 2–10-cell manifest with pairwise identity/path checks across the full range; demonstrate three private controller homes. Preserve exactly-one-group login and single-operator behavior. Stop/restart one cell after shared-listener startup while peers remain usable. This is a trusted-operator local pilot, not hostile-tenant infrastructure or self-service hosting.
- Exclude multi-organization switching, new human roles, billing, remote fleets, database/runtime rewrites and automatic product promotion. The separate [runtime-foundation qualification](../qualify-agent-runtime-foundation/proposal.md) is not incorporated or changed; refresh compatibility evidence if that work changes the runtime.

## Acceptance

- A declared six-case corpus runs reproducibly with isolated repositories and local remotes, immutable inputs/oracles, explicit evidence modes, bounded resources and honest per-trial outcomes.
- One native three-repository campaign completes expand/migrate/contract. Compatibility failure, stale vectors observed before admission/publication, duplicate intake, bypass attempts and restart cannot release dependent work. A separate after-preflight ref-move race retains the actual write as a stale partial outcome and blocks further progression. Unrelated work can progress.
- The canvas exposes goal, stages, dependencies, current blocker/owner, exact decision links, integration results and separate delivery/cleanup outcomes; reconnect and foreign-cell links cannot fabricate state or authority. A predeclared comprehension comparison records improvement, regression or inconclusive evidence.
- Three cells retain distinct state, credentials and evidence across one-cell stop/restart. Cross-cell search, campaign reads, previews, approvals and streams are refused; aliases and copied browser state do not bypass isolation. Existing two-team and local launch regressions pass.
- A retained experiment report separates passed, failed, blocked and unrun work, deterministic versus model judgments, and implementation readiness versus promotion. It recommends promote, revise or stop for each experiment with evidence. Routine checks and applicable disposable native/browser journeys pass before implementation handoff.

## Capabilities

- New [`evaluation-corpus`](specs/evaluation-corpus/spec.md): versioned cases, bounded trials, independent acceptance and evidence classification.
- New [`multi-repository-campaigns`](specs/multi-repository-campaigns/spec.md): bounded campaign intake, staged compatibility and retained partial outcomes.
- New [`mission-canvas`](specs/mission-canvas/spec.md): durable navigation and read-only evidence/decision presentation.
- New [`tenant-cell-pilot`](specs/tenant-cell-pilot/spec.md): bounded manifest, pairwise isolation and independent cell restart.
- Modified [`execution-coordination`](specs/execution-coordination/spec.md): controller-enforced campaign-stage admission alongside existing capacity, ownership and dependency gates.

Detailed experiment matrix, ownership choices, measurements and implementation checkpoints live in [tasks.md](tasks.md). The compact workflow defines proposal, specs and tasks; no separate design artifact is required.
