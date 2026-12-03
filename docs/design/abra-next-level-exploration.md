# AbraCode, next level: 48 big bets

Exploration report · 3 December 2026 · repository baseline `6d0dae1`

## The opportunity

AbraCode could become the control plane for an organization's engineering work: people state outcomes, multiple agent engines execute them, and the platform proves what was authorized, tested and delivered. Its strongest foundation is the deterministic controller and retained evidence around autonomous work. That foundation can support a much bigger product than a conversation with background workers.

My preferred direction is **an open, self-hostable engineering control plane with isolated tenant cells, coordinated multi-repository missions and evidence that survives a change of agent engine**. It is an ambitious product direction with several independently testable pieces. It does not require committing to every architecture experiment in this report.

There are three other credible businesses hiding in the code: an agency platform for managing client engineering, a modernization factory for large code estates, and a product studio where teams explore alternatives before commissioning implementation. Choosing a primary customer matters more than choosing the next framework.

This report contains **48 distinct ideas in six groups of eight**. Each includes the current foundation or gap, the larger change, a concrete first experiment and a reason it could fail. The final sections compare architectural directions and propose a small portfolio of experiments.

## Evidence and limits

I inspected the repository, its OpenSpec capability inventory, relevant full specifications and scenarios, team access implementation, work graph, controller interfaces, memory implementation, package manifests and selected active planning artifacts. I also researched current official product pages and documentation for twelve adjacent solutions. This is a source-based comparison, not a hands-on benchmark. Product claims below describe documented capabilities; the opportunities for AbraCode are my inferences.

The starting worktree was clean. No implementation is part of this exploration. The experiments, targets and architecture sketches below are proposals, not measured AbraCode results or accepted requirements. Effort labels are relative: **L** means a substantial product or subsystem change; **XL** means a platform change or several coordinated subsystems. They are not calendar estimates.

### What AbraCode already has

| Area                    | Observed foundation                                                                                                                                                                                                                                                                                                                                           | Implication for this report                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Execution authority     | SQLite work graph, controller-owned lifecycle, exact-content approvals, independent checks and Review, preservation before retirement. [Architecture](../architecture.md), [delivery requirements](../../openspec/specs/delivery-evidence/spec.md)                                                                                                            | Build on the evidence model. A replacement must preserve its behavior under failure.                                       |
| Agent architecture      | Persistent Abra conversation, independent managed roles, correlated messages and optional scoped project leads. [Supervision](../../openspec/specs/native-supervision/spec.md), [leads](../../openspec/specs/project-leads/spec.md), [messaging](../../openspec/specs/agent-messaging/spec.md)                                                                | “Add multiple agents” is already too small and partly redundant.                                                           |
| Work planning           | Full OpenSpec, lightweight changes, research reports and atomic dependency-aware batches of up to 32 tasks. [Policies](../../openspec/specs/work-policies/spec.md), [batch intake](../../openspec/specs/batch-work-intake/spec.md)                                                                                                                            | Missions should add program-level coordination rather than another task checklist.                                         |
| Team access             | OIDC, dedicated controller homes, session revocation and isolated resources. The current manifest accepts exactly two teams, and login requires exactly one matching team. [Installation code](../../packages/runtime/src/web/team-installation.ts), [access code](../../packages/runtime/src/web/team-access.ts), [pilot](../../examples/team-web/README.md) | There is real team access, but not a general self-service tenant platform.                                                 |
| Isolation               | Qualified AX Tasks, captured resource identities, separate verifier/Review execution and gateway-injected model credentials. [AX requirements](../../openspec/specs/ax-native-execution/spec.md)                                                                                                                                                              | Worker isolation is a foundation. Shared hostile-tenant infrastructure needs its own threat model and acceptance evidence. |
| Interface               | React, Effect atoms, CopilotKit/AG-UI, bounded A2UI/Express views, work search, inspectors, reports, diffs and authenticated previews. [Workspace](../web-workspace.md), [web package](../../apps/web/package.json)                                                                                                                                           | A mission canvas or embedded work app is an extension of existing capabilities.                                            |
| Memory and intake       | Basic Memory integration, shared/repository collections, Memos thoughts and a GitHub work inbox. [Memory implementation](../../packages/runtime/src/memory/collections.ts), [README](../../README.md)                                                                                                                                                         | The opportunity is governed organizational knowledge and broader intake, not merely adding memory.                         |
| Scheduling and recovery | Fairness across eligible repositories, global/repository/role limits, durable intent and reconciliation after missed events. [Coordination](../../openspec/specs/execution-coordination/spec.md)                                                                                                                                                              | Tenant economics, regional placement and distributed ownership are bigger changes than adding a queue.                     |

Two qualifications matter. First, the [team verification record](../verification/team-workspaces.md) distinguishes real browser collaboration from worker provisioning: the recorded manual collaboration used controllers without model credentials or AX assignments, and preview tests used a controlled worker connection. That is useful evidence, not proof of arbitrary production tenant scale. Second, [management autonomy](../../openspec/changes/expand-management-autonomy/proposal.md) and [self-hosted dictation](../../openspec/changes/add-self-hosted-chat-dictation/proposal.md) have existing plans; the former explicitly says it is planning only. Related ideas below go beyond those plans rather than treating them as implemented features.

## Competitor comparison

These are adjacent products with different target customers, not interchangeable equivalents. The “gap” column refers to the inspected AbraCode baseline. It does not assert that a competitor lacks AbraCode's strengths.

| Product or platform         | Current documented strength                                                                                                                                    | What AbraCode could learn or is missing at this scale                                                                          | A distinctive response                                                                                    | Related ideas      |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | ------------------ |
| **Cursor**                  | Cloud-agent automations triggered by schedules and external events; automations can involve multiple repositories. [Automations][C1], [multi-repo update][C1b] | General event-triggered missions and reusable automation distribution beyond the current GitHub inbox and reconciliation loop. | Versioned automation contracts with bounded budgets and exact delivery evidence.                          | 17, 19, 20, 44     |
| **GitHub Copilot agents**   | Central agent management, task steering and continuation into local tools. [Agent management][C2]                                                              | Broader handoff into developers' normal tools and a task surface that remains useful outside Abra's chat.                      | Portable missions whose history and approvals survive an engine or interface change.                      | 9, 12, 21, 22      |
| **Devin Enterprise**        | Organizations with separate configuration, access and usage limits; fine-grained enterprise and organization roles. [Organizations][C3], [RBAC][C3b]           | General organization membership, administration, budgets and policy hierarchy beyond the two-team pilot.                       | Tenant cells that can move between hosted, private-cloud and self-hosted operation.                       | 1–8                |
| **Claude Code**             | Experimental agent teams with independent contexts, shared tasks and inter-agent communication. [Agent teams][C4]                                              | Flexible, task-specific coordination patterns beyond the fixed managed roles and current project leads.                        | Express those patterns as bounded missions while retaining independent verification and controller gates. | 16, 20, 21, 41     |
| **OpenHands**               | Modular agent SDK; enterprise deployment with multi-user RBAC and conversation sharing. [SDK][C5], [enterprise][C5b]                                           | A reusable orchestration product and integration surface for other applications, not just this application.                    | An embeddable control kernel with strict engine qualification and portable evidence.                      | 21, 22, 38, 40     |
| **Ona**                     | Isolated development environments, own-infrastructure deployment and browser/local editor access. [Enterprise][C6]                                             | A polished environment catalog, private-fleet operation and explicit human takeover.                                           | Qualified environment recipes with a visible custody transfer between human and agent.                    | 4, 12, 18, 24      |
| **Warp / Oz**               | Local/cloud orchestration, multiple runtime choices, structured agent coordination and durable messaging. [Orchestration][C7]                                  | Harness independence, a public orchestration surface and heterogeneous fleets.                                                 | Compete on enforceable delivery contracts and tenant isolation rather than parallelism alone.             | 21, 22, 24, 47     |
| **Factory Missions**        | Structured multi-feature work with milestones, orchestration and user-facing validation. [Missions][C8]                                                        | A first-class mission above individual issues, including readiness assessment and coherent feature acceptance.                 | Cross-repository campaigns with program-level evidence and reversible rollout stages.                     | 16–18, 30, 44      |
| **Sourcegraph**             | Search across repository scopes and coordinated batch changes with changeset tracking. [Code Search][C9], [Batch Changes][C9b]                                 | Organization-wide code understanding and migration campaigns, beyond repository registration and issue dependencies.           | Link semantic impact analysis to staged, independently verified migration waves.                          | 17, 25, 29, 44     |
| **CodeRabbit**              | Repository context, a code graph, learnings and sandbox evidence for selected review findings. [Review][C10]                                                   | Richer impact-aware review and an explicit learning loop above existing independent Review and PR feedback.                    | Evidence-backed review findings connected to requirement provenance and evaluation history.               | 25, 26, 29, 30, 43 |
| **Replit Agent**            | Browser-based app testing and a product experience spanning design, collaboration and building. [App testing][C11], [Agent 4][C11b]                            | A smooth product-discovery-to-validation loop for people who are not living in Git or a terminal.                              | A branchable product lab that turns validated designs into exact implementation contracts.                | 14, 15, 41, 46, 48 |
| **Linear's agent platform** | Agents participate in existing issue workflows; delegation can preserve a human assignee's responsibility. [Agent platform][C12], [delegation][C12b]           | Native participation in planning tools, including clear human accountability and two-way state mapping.                        | Make Abra an execution backend inside customers' existing planning workflow.                              | 10, 16, 22         |

The market implication is that background agents, multi-agent execution and mission dashboards are already populated categories. A more defensible hypothesis is **trusted coordination across teams, engines and repositories**, with operational proof attached to the work.

## A. Turn team access into a tenant platform

### 01. A tenant control plane with isolated execution cells

**Bet · XL · Platform foundation.** Build self-service organizations with provisioning, suspension, upgrades, capacity allocation and health. Keep one controller and its authoritative work state inside each isolated cell initially. A shared control plane manages cell lifecycle and routing, without becoming a second owner of issue status or task checklists.

**Foundation and gap.** Dedicated team homes already exist, but the installation schema is explicitly bounded to two teams. This idea changes the operating model rather than merely removing that limit. Devin and OpenHands demonstrate the relevance of organization administration. [C3], [C5b]

**First experiment.** Provision ten disposable cells from one interface, suspend one, restart another and upgrade a third while the others continue. Pass only if credentials, search, streams, previews and retained artifacts remain isolated.

**Main risk / rejection condition.** Operating many cells becomes more expensive than the target customer will pay. Measure idle cost and operator work before choosing shared execution processes.

### 02. Multi-organization membership and resource-level authorization

**Bet · XL · Enterprise collaboration.** Allow one person to belong to several organizations and projects with different abilities: inspect, propose, execute, review, approve or administer. Add a workspace switcher, scoped service principals and explicit rules for shared repositories.

**Foundation and gap.** Current login rejects identities matching anything other than one configured team. Existing worker roles govern agents; they do not supply a general human authorization model. Devin's organization and custom-role model provides a useful comparison. [C3], [C3b]

**First experiment.** Give one person read access to client A and approval rights in client B. Attempt cross-organization reads, copied preview links, search, stale-tab approval and API calls after revocation. Include exports and background streams, not just page navigation.

**Main risk / rejection condition.** An elaborate permission system nobody can explain. Start with a small role set and inspectable decisions; expand only for observed customer workflows.

### 03. Tenant-owned data, keys and residency policies

**Bet · XL · Regulated deployment.** Let each tenant choose where code, reports, model traffic and execution history may live. Bind encryption-key references, retention classes and model-provider restrictions to tenant policy; separate working caches from durable evidence.

**Foundation and gap.** Private homes and gateway credential injection are meaningful foundations. They do not establish tenant-selectable regional storage, encryption administration or coordinated retention across every subsystem. Ona and Devin show demand for deployment and data-control options. [C6], [C3]

**First experiment.** Run two cells with different storage destinations and allowed provider routes. Demonstrate that forbidden placement fails before execution, and that restoring one tenant cannot restore access to another tenant's objects.

**Main risk / rejection condition.** Promising stronger isolation or residency than the model provider and backups actually support. Treat all claims as contracts that require evidence across logs, caches and disaster recovery.

### 04. A hosted coordinator with bring-your-own-cloud execution

**Bet · XL · Distribution.** Offer a shared management experience while execution stays on customer-owned fleets. An outbound authenticated connection advertises capabilities and accepts tenant-scoped work, with explicit behavior during disconnection and credential withdrawal.

**Foundation and gap.** AX enrollment and qualification already solve part of installation trust. The new work is a fleet protocol, customer onboarding and operating a coordinator across independently administered networks. Ona and Warp make own-infrastructure execution an important comparison. [C6], [C7]

**First experiment.** Use two private test fleets with no inbound controller port. Disconnect one during an uncertain admission and prove that reconnect observes the original assignment rather than creating a second writer.

**Main risk / rejection condition.** Ambiguous responsibility between hosted and private systems. Reject a design that cannot say which controller owns each transition when connectivity fails.

### 05. Tenant budgets, fair scheduling and a usage ledger

**Bet · XL · Platform economics.** Turn capacity into an organization-level product: reservations, weighted fairness, per-project spend limits, burst allowances and a ledger of model and compute consumption. Show the cost of waiting, retries and abandoned work as well as successful runs.

**Foundation and gap.** Existing scheduling already rotates eligible repositories and respects several capacity limits. Extend it to economic allocations across tenants rather than adding another local queue. Devin documents organization-specific usage limits. [C3]

**First experiment.** Three tenants compete for the same scarce worker pool. Give them different reservations and budgets, inject retries and delayed usage reports, and verify isolation, no starvation under the stated policy and bounded overspend.

**Main risk / rejection condition.** Provider billing arrives too late for exact enforcement. Reserve estimated cost before admission, reconcile actual usage and publish the remaining uncertainty instead of claiming a perfect hard cap.

### 06. An agency edition with client workspaces and acceptance portals

**Bet · L · A focused commercial wedge.** Let an agency operate many client engagements with separate repositories, models, budgets and deliverables. Clients receive a narrow portal for previews, questions, acceptance and release evidence; agency staff retain their own production workspace.

**Foundation and gap.** Current teams separate resources, but do not model an agency working across clients or a client-facing acceptance experience. This is a different customer workflow from internal engineering teams and should influence packaging from the start.

**First experiment.** Simulate three client projects. A client sees only their approved deliverables and preview, while an agency operator can compare workloads without mixing raw code or conversations. Record the time required to obtain acceptance.

**Main risk / rejection condition.** Custom branding overwhelms the execution product. Prove that the portal reduces coordination work before building extensive white-label customization.

### 07. A lifecycle for human and agent identities

**Bet · L · Enterprise operations.** Manage invitations, identity-provider provisioning, employee departure, agent service principals and time-bounded delegated grants. Make “who acted on whose behalf?” answerable for every consequential operation.

**Foundation and gap.** OIDC login and revocation exist; membership changes currently take effect at next login in the pilot. Agent session ownership is also well developed. The opportunity is joining human employment lifecycle, service identity and retained execution provenance. Devin's enterprise documentation includes SCIM and IdP controls alongside RBAC. [C3b]

**First experiment.** Remove a member while a browser stream, approval form and delegated execution are active. Verify new authority is withdrawn, already performed work remains historically attributable and an administrator can distinguish cancellation from unexecuted intent.

**Main risk / rejection condition.** Immediate revocation is promised without a defined propagation bound. Specify the bound and test every active transport.

### 08. Portable tenants, disaster recovery and complete offboarding

**Bet · XL · Trust and distribution.** Export a tenant as a verifiable package containing work state, planning references, retained Git objects, artifacts, configuration and compatible history. Support restore into another installation, with new credential enrollment and explicit handling of in-flight work.

**Foundation and gap.** AbraCode already retains evidence after worker retirement. A tenant-level restore must make SQLite, native records, files, memory and external AX identities coherent. Copying a directory is not sufficient when live resource identities can change.

**First experiment.** Back up a disposable tenant mid-mission, restore it elsewhere and show readable history without silently adopting live source resources. Run a separate offboarding test with a manifest of deleted, retained and externally controlled data.

**Main risk / rejection condition.** A restore accidentally reacquires execution authority. Restored evidence should remain inspectable while live custody is re-established through explicit validation.

## B. Redesign the product around collaborative outcomes

### 09. A mission canvas alongside conversation

**Bet · L · Product redesign.** Give major work a durable visual home: goal, dependency graph, alternatives, milestones, live executions, decisions and release evidence. Chat becomes one way to change or inspect a mission, with deep links back to the exact objects being discussed.

**Foundation and gap.** Search, inspectors, A2UI boards and reports already exist. The shift is from assembling views inside conversation to having a stable mission object that several people can navigate. GitHub and Factory provide useful management-surface comparisons. [C2], [C8]

**First experiment.** Use one multi-feature project to compare the current workflow with a clickable mission prototype. Ask a new participant to identify the goal, blocked work, next decision and verified deliverables without reading the full transcript.

**Main risk / rejection condition.** A decorative graph adds navigation work. Retain the canvas only if it improves comprehension and decisions in observed tasks.

### 10. A collaborative decision room with approval quorums

**Bet · L · Team governance.** Turn major decisions into reviewable packages: alternatives, consequences, affected owners, comments and explicit approval rules. Support cases such as product approval plus security approval, while preserving content identity and recording dissent.

**Foundation and gap.** Durable questions and exact-content forms already exist. The larger addition is multi-person deliberation and quorum policy rather than another notification inbox. Linear's separation of human ownership and agent delegation is a useful accountability model. [C12b]

**First experiment.** Require two independent approvals for one plan, revise the plan between responses and verify that stale approvals cannot complete the new quorum. Test concurrent comments, withdrawal and identity revocation.

**Main risk / rejection condition.** Enterprise governance slows every small change. Make policy proportional to consequence and keep existing lightweight workflows available.

### 11. Multiplayer workspaces with scoped conversations

**Bet · XL · Collaboration.** Add presence, shared annotations, task rooms, mentions and private drafts. Distinguish an individual exploration from team-visible instructions, and show who submitted a request without fragmenting controller authority.

**Foundation and gap.** Alice and Bob can already share a team's persistent Abra conversation. That is different from concurrent collaborative work with room-specific context and visibility. This would deliberately revisit the single-conversation product constraint in the current supervision spec.

**First experiment.** Three people investigate one project from different tabs. Demonstrate concurrent annotations, private-to-team publication, reconnect and a departure from the team without leaking another room's draft or history.

**Main risk / rejection condition.** Context becomes fragmented and contradictory. Keep a single authoritative mission record and make visibility explicit rather than copying every message into every context.

### 12. Explicit human takeover and return-to-agent custody

**Bet · XL · Developer experience.** Open a live execution in a browser IDE or local editor, suspend automated writing, let a human inspect and edit, then return a new candidate through fresh verification. Carry mission context, decisions and evidence through the handoff.

**Foundation and gap.** Worker inspection is intentionally read-only today. GitHub supports continuation in developer tools, and Ona emphasizes browser and local editors. AbraCode could make the custody transition itself a first-class, auditable operation. [C2], [C6]

**First experiment.** Pause an Apply worker, open its checkout for a human, edit one file, then return control. Race a stale worker write against takeover and prove that only one writer remains authorized. Invalidate prior checks for changed content.

**Main risk / rejection condition.** “Open in IDE” bypasses the controller. A handoff that cannot preserve exclusive custody is an unsafe shortcut.

### 13. A mobile and voice command center for asynchronous decisions

**Bet · L · New interaction model.** Design a compact experience for briefings, decision packages, annotated voice feedback and explicit submission. Deliver meaningful updates at an appropriate cadence, with links to evidence and a clear distinction between recorded draft and authorized action.

**Foundation and gap.** Responsive navigation exists and self-hosted dictation is already planned. The larger idea is an asynchronous operating experience, not another microphone button. Ona's multi-device workflow provides a comparison. [C6]

**First experiment.** On a phone, review a day's work, ask a follow-up by voice and resolve one content-bound decision. Switch accounts, disconnect and resume without losing the draft or attaching it to another tenant.

**Main risk / rejection condition.** Notifications become interruption rather than assistance. Measure useful decisions completed and unwanted interruptions, not notification engagement.

### 14. A branchable visual product lab

**Bet · XL · Product discovery.** Let users compare alternative layouts and workflows against a running preview, annotate screenshots and branch a design hypothesis. The selected alternative becomes a proposed implementation contract with assets, interaction states and acceptance journeys.

**Foundation and gap.** Previews, reports and generated views are already present. The missing layer is durable product alternatives and their explicit promotion into work. Replit's design/build experience is a useful benchmark for approachability. [C11b]

**First experiment.** Produce three alternatives for one important flow in disposable branches. Have a product owner select and annotate one, then trace each accepted interaction into its proposed acceptance scenario.

**Main risk / rejection condition.** Beautiful mockups conceal unimplemented states and accessibility gaps. The lab should make assumptions and missing behavior visible before commissioning code.

### 15. User-authored work apps built from the existing generated UI

**Bet · L · Platform product.** Let teams save, parameterize and share mission-specific work apps: a release room, migration tracker, incident console or client acceptance desk. Users can inspect and edit the declarative layout and bindings instead of depending on another prompt to recreate it.

**Foundation and gap.** A2UI/Express already creates bounded work surfaces. The new capability is an app lifecycle: ownership, versions, sharing, permissions and durable data bindings. It must keep the existing separation between generated presentation and authorized controller actions.

**First experiment.** Build one release room from the current catalog, share it with another person, update its layout and reopen the historical revision. Verify every binding is reauthorized for the viewer.

**Main risk / rejection condition.** A second application platform consumes the roadmap. Require actual reuse of a small catalog before adding arbitrary extensions.

### 16. Outcome portfolios with accountable human owners

**Bet · XL · Strategic product expansion.** Model initiatives above issues: “reduce onboarding time,” “retire the old authentication service” or “ship enterprise billing.” Connect goals, evidence, milestone decisions and the human accountable for value. Let scoped project leads recommend work against these outcomes.

**Foundation and gap.** Project leads and dependency-aware batches exist; delegated management expansion is planned separately. Neither alone supplies a portfolio model or evidence that completed code achieved the intended result. Factory's multi-feature missions and Linear's accountability model are relevant. [C8], [C12b]

**First experiment.** Connect an initiative to three repositories, five issues and one observable success measure. Produce a progress view that distinguishes tasks shipped from outcome evidence still missing.

**Main risk / rejection condition.** Invented productivity scores look authoritative. Keep metrics sourced and show attribution uncertainty instead of declaring business impact from merge counts.

## C. Expand what the execution platform can do

### 17. Coordinated multi-repository campaigns

**Bet · XL · High-value enterprise feature.** Support migrations that span services, libraries and clients with compatibility stages, per-repository plans, integration verification and rollout waves. A campaign owns the coordination contract; individual issues and OpenSpec artifacts retain their existing authorities.

**Foundation and gap.** Cross-repository issue dependencies are a start, but they do not define compatibility across independently deployable repositories or coordinated rollout. Sourcegraph's batch changes and Cursor's multi-repo automations establish a strong comparison. [C9b], [C1b]

**First experiment.** Rename an API across a service, SDK and consumer in local disposable repositories. Demonstrate an expand/migrate/contract sequence, a consumer that remains compatible and a failed wave that stops later publication.

**Main risk / rejection condition.** Pretending multiple forges and deployments form one transaction. Model partial delivery and compensation explicitly; do not promise atomic cross-repository merges.

### 18. Qualified environment blueprints and warm preparation

**Bet · L · Adoption and reliability.** Publish versioned environment recipes for common stacks, with dependencies, service fixtures, supported journeys and readiness checks. Reuse prepared layers while keeping source imports exact and every writer's mutable state independent.

**Foundation and gap.** AX Workspace preparation and qualification already exist. The larger feature is a customer-facing blueprint catalog, reproducible updates and onboarding guidance. Ona, Warp and Factory emphasize prepared environments or readiness. [C6], [C7], [C8]

**First experiment.** Onboard a frontend, API and polyglot repository from catalog recipes. Change a toolchain version and prove qualification is invalidated as appropriate. Record setup time, cache benefit and isolation failures.

**Main risk / rejection condition.** A popular blueprint silently becomes a supply-chain dependency for every tenant. Version recipes immutably, inspect provenance and make promotion a deliberate operation.

### 19. An event-driven mission automation engine

**Bet · L · Always-on workflows.** Turn schedules, issue events, CI failures, alerts and explicit webhooks into bounded proposed or preauthorized missions. Give automations versions, simulation mode, deduplication identities, budgets and a visible owner.

**Foundation and gap.** Native events already trigger reconciliation and the GitHub inbox supplies intake. A general automation product needs event-source adapters and clear authority to create new work. Cursor Automations is a direct comparison. [C1]

**First experiment.** Replay a duplicate delivery of an issue label event and a CI failure. Demonstrate one retained mission, event provenance and no unexpected work after disabling the automation. Simulate an event storm before using real integrations.

**Main risk / rejection condition.** Cheap event ingestion produces expensive recursive work. Enforce admission limits and distinguish observing existing work from authorizing new missions.

### 20. A catalog of tested specialist teams and mission recipes

**Bet · L · Ecosystem.** Package reusable arrangements such as migration teams, incident investigators and accessibility reviewers. A recipe declares roles, artifacts, supported tools, cost limits and qualification evidence. Tenant administrators choose which versions may run.

**Foundation and gap.** Bundled engineering skills and fixed managed roles already provide procedures. This is distribution and lifecycle for an entire tested mission pattern. Factory's skill-aware missions and Claude's task-specific teams suggest the value. [C8], [C4]

**First experiment.** Publish one migration recipe and one investigation recipe, then run each against an unfamiliar fixture repository. A recipe requesting forbidden capabilities must fail at admission without widening any role.

**Main risk / rejection condition.** A marketplace of plausible prompts with no repeatability. Require an evaluation set, provenance and observed limitations before treating a recipe as trusted.

### 21. Multiple agent engines behind one execution contract

**Bet · XL · Strategic independence.** Retain OpenCode as one engine and qualify a second real coding engine through a small interface for admission, observation, cancellation, resumability and retained evidence. A task may choose a compatible engine under explicit policy.

**Foundation and gap.** Current native sessions, guards and tool observations are OpenCode-specific. Model-provider choice already exists; engine independence is substantially harder. Warp documents mixed runtime orchestration, and ACP offers a relevant interoperability protocol. [C7], [T1]

**First experiment.** Run the same lightweight fixture through OpenCode and a second engine. Inject lost acknowledgements, stop races, forbidden tool attempts and restart. Keep engine-specific evidence where semantics differ.

**Main risk / rejection condition.** A generic prompt/response wrapper hides incompatible custody guarantees. Mark an engine unsupported for any workflow whose required behavior it cannot prove.

### 22. AbraCode as an execution backend inside existing tools

**Bet · XL · Distribution.** Offer a versioned external command and observation interface, then integrate with Linear, GitHub, GitLab, IDEs or internal portals. Track external requests by installation identity and idempotency key, with webhook receipts and clear human ownership.

**Foundation and gap.** The controller already exposes named ports internally and the browser has a gateway. External applications need stable contracts, installation scopes, service identities and durable event delivery. Linear's agent platform is a particularly concrete integration target. [C12]

**First experiment.** Use a fake external planning system to create, cancel and inspect work through response loss and reordered updates. Decide which system owns external issue status and which owns execution state; never let both mutate the same field independently.

**Main risk / rejection condition.** Two-way sync creates a second work authority. Keep mapping, reconciliation and conflict behavior explicit before adding real integrations.

### 23. Measured model routing and explicit escalation policies

**Bet · L · Quality and economics.** Select models by task class, evaluated capability, budget and tenant restrictions. Offer explicit escalation ladders: a lower-cost research pass may propose a stronger implementation model, with the transition recorded as a new authorized selection.

**Foundation and gap.** Role overrides, profiles and captured task selections already exist. The addition is an empirical routing policy, not silent fallback after provider failure. Preserve captured selections and treat any new route as an observable policy decision.

**First experiment.** Evaluate two approved routes on the same held-out fixture tasks. Measure accepted outcomes, total retries, spend and review burden; introduce an outage and verify no unconfigured substitution occurs.

**Main risk / rejection condition.** Benchmark winners fail on real tenant work or shared models correlate errors. Keep a conservative baseline and require evidence before routing changes become default.

### 24. A heterogeneous, regional worker fleet

**Bet · XL · Scale and reach.** Place tasks according to required operating system, architecture, toolchain, hardware, network access and tenant policy. Support regional pools and specialist hosts rather than assuming every worker has the same environment.

**Foundation and gap.** Existing capacity is primarily controller/repository/role oriented and managed execution uses qualified AX. The platform expansion adds fleet inventory, placement and resource accounting. Warp and Ona provide relevant cloud/private execution comparisons. [C7], [C6]

**First experiment.** Model Linux, macOS and GPU-capable pools using disposable or simulated workers. Show that incompatible work remains blocked with a concrete reason and that losing a pool does not duplicate its uncertain assignments.

**Main risk / rejection condition.** Expanding supported platforms multiplies qualification work. Begin with one customer-required specialty pool and publish the exact workloads it supports.

## D. Make evidence, knowledge and economics compound

### 25. An organization-wide code and context graph

**Bet · XL · Technical differentiation.** Connect repositories, symbols, services, schemas, tests, owners, requirements and prior decisions. Answer “what breaks if this changes?” with revision-bound source references and an explicit account of unknown edges.

**Foundation and gap.** Work dependencies and repository-scoped memory already exist. The new graph models code relationships and organizational context, with retrieval filtered before disclosure. Sourcegraph's repository search and CodeRabbit's code graph are useful comparisons. [C9], [C10]

**First experiment.** Index three related repositories and answer a set of manually checked impact questions. Change an API and permissions, then measure stale results, missed dependents and unauthorized disclosures.

**Main risk / rejection condition.** A graph looks comprehensive while missing dynamic dependencies. Start with compiler-derived relationships and clearly separate inferred links from observed ones. Do not select a graph database before testing the queries.

### 26. Governed memory with evidence, expiry and promotion

**Bet · L · Organizational learning.** Give memory entries owners, source revisions, applicability conditions, expiry and review history. Let workers suggest lessons, while independent evidence and human curation determine promotion into shared organizational knowledge.

**Foundation and gap.** Basic Memory collections and a lesson-to-skill path already exist; the [memory comparison](../agent-memory-comparison.md) explores alternatives. This idea adds governance and automatic invalidation, rather than replacing one retrieval provider with another. CodeRabbit's learnings provide a relevant comparison. [C10]

**First experiment.** Capture twenty lessons from fixture runs, intentionally contradict several and change their source revisions. Test whether retrieval explains the conflict and avoids presenting expired advice as current fact.

**Main risk / rejection condition.** Automatically extracted beliefs become trusted instructions. Preserve evidence and keep publication authority separate from a worker's confidence.

### 27. An execution time machine and replay debugger

**Bet · XL · Developer trust.** Navigate a run through the exact source, plan, prompt context, tool observations, operations and decision receipts that existed at each point. Fork a historical point into a new experiment without rewriting the original history.

**Foundation and gap.** Captured context, retained Git objects and worker history already supply much of the raw material. A time machine joins them into a coherent debugging experience and distinguishes re-rendering recorded evidence from running tools again.

**First experiment.** Investigate an injected lost-admission response and a stale approval using only a retained run package. Reconstruct the controller's permitted next action without calling a model or mutating the old execution.

**Main risk / rejection condition.** Promising deterministic LLM replay. Recorded inspection can be deterministic; a fresh model or external tool run is a new experiment with new identities and possible different results.

### 28. A portable, content-addressed evidence store

**Bet · XL · Infrastructure and ecosystem.** Store reports, screenshots, command logs, source manifests and review receipts as immutable objects with digests, tenant authorization and retention policy. Reference them from the controller instead of coupling all evidence to one host's paths.

**Foundation and gap.** Existing publications already use immutable revisions, hashes and retained receipts. The extension adds remote storage, tenant-aware authorization, restore manifests and garbage collection across controllers.

**First experiment.** Move one completed disposable execution's artifacts into an object store, retire its worker and restore its controller elsewhere. Verify hashes, authorization, range/download behavior and a missing-object diagnostic.

**Main risk / rejection condition.** Global deduplication leaks object existence or crosses tenant ownership. Start with tenant-local addressing and explicit retention roots. A content hash proves bytes, not that those bytes are true.

### 29. A decision and requirement provenance graph

**Bet · L · Explainability.** Trace a delivered behavior from user request through scope decisions, accepted requirements, changed symbols, checks and review findings. Support reverse queries: “which releases relied on the assumption we just invalidated?”

**Foundation and gap.** Exact-content evidence already exists, but content identity alone does not explain semantic coverage. This graph complements code impact analysis in idea 25: one tracks why and acceptance, the other tracks technical relationships. CodeRabbit's contextual reviews are a useful comparison. [C10]

**First experiment.** Map ten requirements to a delivered fixture change and its evidence. Remove one assertion or alter one requirement and verify that the affected coverage becomes uncertain rather than remaining green by association.

**Main risk / rejection condition.** Agents invent convincing links. Require source references and distinguish asserted, independently checked and still-unproven relationships.

### 30. A native evaluation and regression laboratory

**Bet · XL · A foundation for autonomy.** Compare agent engines, model routes, skills and workflow changes using frozen tasks, blinded review and fault scenarios. Track completion quality, policy violations, recovery behavior, cost and human intervention.

**Foundation and gap.** The project has disposable native journeys, failure fixtures and operational recipes. Productize that capability as a repeatable customer or maintainer evaluation system. Factory's readiness emphasis and OpenHands' modular SDK are useful comparisons. [C8], [C5]

**First experiment.** Run a small held-out corpus through the current workflow and one proposed alternative. Include failed checks, ambiguous external writes, malicious repository content and changed approval targets. Publish failures as well as averages.

**Main risk / rejection condition.** Optimizing to fixtures rewards gaming. Rotate hold-outs, blind reviewers to the route and include customer-representative journeys before promoting defaults.

### 31. An outcome economics dashboard

**Bet · L · Buyer value.** Report cost per accepted change, review effort, elapsed waiting time, rework and abandoned missions. Let teams compare workflows against their own baseline and make budget decisions using total effort rather than token counts alone.

**Foundation and gap.** Capacity and operational measurements exist. A product-level ledger must connect spend to accepted outcomes and subsequent rework without pretending every line of code has measurable business value.

**First experiment.** Instrument twenty comparable disposable or explicitly consented tasks. Reconcile available model and compute costs, record human review time and separate successful delivery from unresolved acceptance. Compare alternative routes from idea 23.

**Main risk / rejection condition.** Ranking individual developers or presenting speculative savings as fact undermines trust. Prefer team-level workflow comparisons with sample sizes and uncertainty.

### 32. An operator console with tenant-level service objectives

**Bet · L · Production operations.** Show queue age, admission delays, unhealthy fleets, evidence-storage failures, stuck custody and tenant-specific degradation. Connect traces to durable receipts and provide rehearsed recovery procedures and tenant-scoped maintenance controls.

**Foundation and gap.** Bounded diagnostics and correlated measurements are already specified. The larger product is a fleet operations experience with service objectives and drills. It should distinguish live service health from correctness of completed work.

**First experiment.** Run a fault exercise that drops native events, restarts a controller and makes artifact storage unavailable. Have an operator identify the affected tenants and restore progress using the console without reading arbitrary raw logs.

**Main risk / rejection condition.** Dashboards create a parallel interpretation of lifecycle state. Use read-only projections and retain the controller as the authority for recovery actions.

## E. Radical architecture and stack experiments

### 33. A PostgreSQL control plane with local SQLite cells

**Bet · XL · A deployment option.** Introduce PostgreSQL for global tenant registry, fleet scheduling and, only if required, distributed execution ownership. Keep local SQLite cells for self-hosted or disconnected deployments. Define the actual shared behavior at a deep module interface rather than mirroring every database method.

**Foundation and gap.** Work graph transactions and kernel file locks currently coordinate processes on one host. Distributed operation requires new ownership and fencing semantics; a database swap alone does not provide them. PostgreSQL row security can support tenant filtering, subject to its documented bypass behavior. [T2]

**First experiment.** Implement the same admission race in two disposable controllers, then test lease expiry, delayed results and connection-pool tenant switching. Require at most one current owner and stale-result rejection.

**Main risk / rejection condition.** Two databases create two authorities and doubled maintenance. Prefer a global registry plus isolated cells unless shared transactional execution state is demonstrably necessary.

### 34. Compare a durable Effect workflow with Temporal

**Bet · XL · Orchestration experiment.** Re-express one execution path using a durable workflow mechanism and compare it with the current Effect controller. Test the installed Effect facilities directly; use Temporal as a separate candidate for persistent waits, replay and worker recovery. Temporal documents recorded workflow history and replay. [T3]

**Foundation and gap.** AbraCode already has durable intents, fencing, reconciliation and exact postcondition checks. The experiment asks whether some recovery plumbing can disappear behind a smaller interface while preserving the domain guarantees.

**First experiment.** Model plan approval through one verification and publication step. Kill processes before submission, after remote success and before receipt commit. Compare code removed, operational dependencies and recovery outcomes across implementations.

**Main risk / rejection condition.** Workflow replay is mistaken for exactly-once external effects. Git, forges and engines still need idempotency, fencing and postcondition reconciliation; reject a design that hides those obligations.

### 35. Event-sourced execution with a transactional outbox

**Bet · XL · State model experiment.** Make accepted lifecycle facts append-only and rebuild read models from them. Commit outgoing notification or work intents transactionally with the state change, then deliver them through an idempotent dispatcher.

**Foundation and gap.** Existing work events, durable records and invalidations are not automatically a complete event-sourced system. This would deliberately redesign how execution facts and projections are persisted, with one defined owner for the accepted event sequence.

**First experiment.** Build a shadow projection for one workflow slice without changing live authority. Replay a recorded sequence, inject duplicate and reordered deliveries, and compare the resulting state with the current controller's retained record.

**Main risk / rejection condition.** Schema evolution and replay become harder than updating records. Demand a concrete gain in auditability or distributed delivery reliability before changing the authoritative model.

### 36. A BEAM-native AbraCode using Elixir, OTP and LiveView

**Bet · XL · Wild alternate stack.** Explore a system with a supervised process per tenant and execution, durable state outside the process and a LiveView operations interface. OTP explicitly models supervised workers; LiveView maintains server-side view processes and sends rendered changes. [T4], [T5]

**Foundation and gap.** Effect already provides scoped concurrency in the current TypeScript stack. This is an alternative programming and operations model, not an automatic reliability upgrade. It would also need a plan for the existing React/A2UI presentation capabilities and OpenCode integration.

**First experiment.** Build only an isolated approval-and-cancellation flow backed by fixture adapters. Crash its process repeatedly and compare implementation clarity, resource cost and recovery with the current behavior.

**Main risk / rejection condition.** An attractive actor model hides database, external-effect and migration work. Reject it if the prototype only restates the current controller in another language.

### 37. A small Rust authority kernel with a TypeScript product shell

**Bet · XL · Alternative refactor.** Move custody, durable operation admission, process control and evidence verification into a narrow native kernel. Keep agent integration and the browser product in TypeScript. Investigate whether explicit types and a standalone binary simplify installation and ownership-sensitive code.

**Foundation and gap.** Current native locks, process cleanup and controller gates are real complexity. Rust's Tokio documents cancellation and graceful shutdown primitives, but those primitives do not prove AbraCode's domain behavior. [T6]

**First experiment.** Extract one command-verification lifecycle behind a real interface and compare cancellation correctness, distribution size, diagnostics and the facts callers must know. Reuse the same observable acceptance scenarios.

**Main risk / rejection condition.** The language seam spreads ordering constraints across two runtimes. Reject the kernel if it becomes a thin RPC facade that leaves all difficult reasoning in its callers.

### 38. A simpler frontend transport, or an embeddable workbench SDK

**Bet · L · Competing simplification directions.** Test two alternatives for the current CopilotKit/AG-UI/A2UI integration: a direct controller-native React client with fewer translation layers, and a small embeddable workbench that other products can host. Choose based on actual reuse and behavior, not framework preference.

**Foundation and gap.** The current integration already deliberately disables automatic A2UI tool-loop middleware because OpenCode owns the loop. The question is whether each remaining layer earns its interface complexity. This does not assume the libraries are the cause of any current issue.

**First experiment.** Rebuild one transcript, one native approval and one retained generated surface in a disposable prototype. Compare reconnect behavior, inaccessible states, bundle cost, code deleted and external embedding effort.

**Main risk / rejection condition.** Recreating upstream functionality costs more than the removed dependencies. Preserve the existing implementation unless a complete vertical slice demonstrates a material improvement.

### 39. Portable execution substrates with a qualification contract

**Bet · XL · Infrastructure independence.** Keep AX as the supported baseline while testing another real substrate, such as a Firecracker-based executor, through the coding-execution contract. Qualification should specify source import, credential handling, cancellation, resource identity, preview revocation and retained history. Firecracker is a microVM technology; it is not a ready-made AbraCode executor. [T7]

**Foundation and gap.** Current specifications deliberately require AX and forbid a selectable direct backend. This experiment would need an explicit later spec change before production use, plus infrastructure that the alternative does not supply on its own.

**First experiment.** Run one verifier and one writer fixture on the alternate substrate, including same-name replacement and lost-delete responses. Compare the complete operating cost and guarantees.

**Main risk / rejection condition.** Portability erases useful AX semantics. Keep a substrate unsupported where it cannot satisfy the contract; do not reduce the contract to make adapters look interchangeable.

### 40. Compile approved intent into an executable mission contract

**Bet · XL · A possible long-term core.** Treat a plan as input to a compiler that produces typed roles, allowed transitions, required evidence, budgets and delivery conditions. Validate that contract before execution and bind approvals to its exact version. Agents propose changes; the controller interprets approved contracts.

**Foundation and gap.** OpenSpec already owns real artifacts and tasks, while typed controller policies enforce gates. The new piece is a deliberately bounded intermediate representation connecting planning meaning to executable policy without letting prose grant permissions.

**First experiment.** Compile two existing workflows into a small contract and reject contradictory permissions, unbounded retry cycles and delivery paths without verification. Compare the compiled route with existing controller behavior on fixtures.

**Main risk / rejection condition.** Building a second OpenSpec or a general workflow language. Keep artifacts authoritative and the representation narrow; reject it if users must maintain two independent plans.

## F. Ambitious proofs of concept and new product categories

### 41. Competitive design tournaments with blind evaluation

**Bet · L · Wild POC.** Commission several independent solutions to a bounded problem: different architectures, UI flows or implementation approaches. Score them against a predeclared rubric, blind the evaluator to the producing model and let humans inspect tradeoffs before promotion.

**Foundation and gap.** Independent workers and Review already exist. A tournament adds multiple legitimate candidate branches, fair comparison and a retained selection rationale. Claude's parallel research patterns and Replit's design workflow provide adjacent inspiration. [C4], [C11b]

**First experiment.** Use three isolated fixture branches to solve the same user flow. Compare correctness, accessibility, maintainability and total cost, then commission a separate integration task for the chosen candidate.

**Main risk / rejection condition.** More samples create more persuasive but equally flawed answers. Retain the experiment only if blinded acceptance improves enough to justify the extra review and compute.

### 42. A digital twin for organizational change simulation

**Bet · XL · Research POC.** Simulate a proposed migration, dependency graph or capacity policy before executing it. Use historical task durations and explicit uncertainty to explore bottlenecks, incompatible rollout orders and budget exposure. Allow users to change assumptions interactively.

**Foundation and gap.** Existing work dependencies, capacity policies and retained execution history could supply inputs. The missing capability is counterfactual analysis, with a clear separation between observed data and model assumptions.

**First experiment.** Replay a completed fixture campaign under two capacity policies and one simulated repository outage. Compare predicted outcomes with controlled runs; show ranges and failure cases instead of a single authoritative completion date.

**Main risk / rejection condition.** A visually convincing simulation encourages false precision. Reject a forecasting claim unless the model is calibrated on held-out runs and exposes its assumptions.

### 43. A self-improvement foundry with evaluated skill promotion

**Bet · XL · Compounding autonomy.** Let repeated failures and successful repairs generate candidate procedure improvements, regression cases or specialist recipes. Run candidates against an evaluation set and propose a reviewed promotion into a new version of the agent package.

**Foundation and gap.** Memory, engineering skills and explicit instruction ownership already exist. This adds an improvement pipeline above them. It must preserve existing native skill identities, retained context and authority boundaries; an agent editing its own active instructions is a different and much riskier design.

**First experiment.** Introduce a recurring fixture error. Generate a candidate lesson and skill revision, evaluate on unseen variants and show an explicit diff and promotion report.

**Main risk / rejection condition.** Local improvements degrade unrelated work or optimize benchmark quirks. Require hold-out performance, negative cases and rollback of future defaults without rewriting captured admissions.

### 44. A continuous modernization factory

**Bet · XL · A focused product business.** Offer managed campaigns for framework upgrades, deprecated API removal, dependency migrations and recurring architectural cleanup. Include discovery, compatibility planning, pilot repositories, rollout waves and a long-lived record of remaining exceptions.

**Foundation and gap.** Individual implementation policies and batch intake exist. This combines multi-repository campaigns, code understanding and reusable recipes into a complete customer outcome. Sourcegraph Batch Changes is an especially relevant comparison. [C9b]

**First experiment.** Upgrade a fixture library across five local repositories, including one incompatible consumer and one intentionally failing test. Prove that the pilot surfaces the exception and later waves stop appropriately.

**Main risk / rejection condition.** Generating dozens of PRs transfers the burden to humans. Measure accepted migration completion and review effort, not the number of proposed patches.

### 45. An incident investigation and bounded remediation service

**Bet · XL · New operational workflow.** Ingest incident evidence, correlate a regression with recent deliveries, reproduce it in a safe environment and prepare a narrow remediation. Separate investigative access, code changes and production actions into independently authorized capabilities.

**Foundation and gap.** Research work, retained delivery identity and independent verification are strong ingredients. Production telemetry access and incident response are new trust and delivery domains; existing repository shell permission must not imply production access. Warp lists incident-response applications as an orchestration use case. [C7b]

**First experiment.** Use a synthetic alert and recorded telemetry to identify a seeded regression, produce a reproducer and prepare a verified fix. Stop before deployment and demonstrate a separate authorization requirement for any operational action.

**Main risk / rejection condition.** Diagnosis consumes sensitive data or follows misleading alerts. Start with read-only, scoped synthetic evidence and explicit confidence limits before considering live incident integrations.

### 46. Close the loop from shipped code to product evidence

**Bet · XL · Outcome validation.** Connect an accepted change to a rollout, experiment or customer journey, then observe whether the intended behavior improved. A technically completed issue can remain linked to an outcome that is still unproven, failed or reversed.

**Foundation and gap.** Current evidence proves properties of the delivered candidate and publication. It does not, by itself, prove user value after release. Replit's browser app testing is useful adjacent inspiration, but post-release validation goes further. [C11]

**First experiment.** In a synthetic app, ship a navigation change with a predeclared behavioral measure. Run controlled journeys before and after, attach results and record a failed hypothesis without relabeling the original verified delivery as nonexistent.

**Main risk / rejection condition.** Product attribution and analytics privacy become larger than coding. Begin with explicit acceptance journeys and consented measurements, not inferred surveillance of users.

### 47. Federated agent contracting between organizations

**Bet · XL · Wild ecosystem POC.** Let one organization's controller commission a narrowly scoped service from another: an independent security review, migration analysis or specialist verification. Exchange a signed work contract, selected inputs and a verifiable result package rather than sharing the entire workspace.

**Foundation and gap.** Current correlated messaging assumes controller-owned identities. Federation adds separate trust roots, negotiated disclosure, contractual capabilities and explicit acceptance of foreign evidence. This differs from BYOC execution: both parties remain independently governed organizations.

**First experiment.** Two disposable controllers exchange a review request for a public fixture commit. Verify request identity, result provenance, expiry and replay protection, then demonstrate that a signed foreign pass cannot directly authorize a protected local merge.

**Main risk / rejection condition.** Cryptographic signatures get mistaken for correctness or business trust. Local policy must decide what foreign evidence can satisfy; signatures only identify its issuer and bytes.

### 48. A product and research studio beyond code-only delivery

**Bet · XL · Category expansion.** Let missions produce evidence-backed specifications, documentation, data analyses, design studies and runnable prototypes, with coding as one delivery mode. Add artifact-specific review and publication contracts so a research report is judged by research criteria rather than fictional coding progress.

**Foundation and gap.** Research-only work and rich retained reports already exist. The expansion is a coherent studio for multi-artifact outcomes and independent evaluation, including links between discovery artifacts and later implementation. Replit's product-building experience is an adjacent comparison. [C11b]

**First experiment.** Explore one hypothetical product through a research dossier, interface alternatives and a disposable prototype. Give each artifact its own evidence and acceptance, then create a separately authorized implementation proposal from the selected direction.

**Main risk / rejection condition.** Generalizing too early dilutes AbraCode's engineering advantage. Keep the studio focused on artifacts that directly improve engineering decisions before pursuing arbitrary office automation.

## Architecture choices worth comparing

The experiments above are alternatives and combinations, not a recommendation to introduce all these systems. In particular, three new databases, two workflow engines and a rewrite would make the project harder to operate before proving a bigger product.

| Direction                                                          | Product it best supports                                      | What it preserves                                       | Largest new obligation                                                 | Experiment that should decide            |
| ------------------------------------------------------------------ | ------------------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------- |
| **Current Effect/TypeScript, isolated tenant cells**               | Self-hosted teams and a first hosted/agency edition           | Most existing controller and native acceptance behavior | Automated provisioning, tenant lifecycle and cost of many cells        | 01 with 05 and 08                        |
| **Effect/TypeScript plus PostgreSQL shared coordination**          | Larger shared fleets and centralized administration           | Existing product and agent integrations                 | Distributed fencing, transaction design and tenant filtering           | 33 under contention and partitions       |
| **Effect/TypeScript plus durable workflow execution**              | Long missions with persistent waits and many recovery paths   | Domain gates and most adapters                          | Replay/versioning rules and another operational dependency if external | 34 against the current crash fixtures    |
| **Elixir/OTP plus LiveView**                                       | A real-time operational control product                       | Domain concepts and external integration contracts      | A substantial runtime/UI rewrite and migration of evidence behavior    | 36 as a complete isolated vertical slice |
| **Rust kernel plus TypeScript shell**                              | A distributable authority kernel embedded in several products | Product UI and most integration code                    | Cross-language contract, migration and packaging                       | 37 with the same cancellation scenarios  |
| **Public control kernel plus qualified engine/substrate adapters** | An open ecosystem and execution backend                       | Controller-owned acceptance and retained evidence       | Proving semantic compatibility across actual implementations           | 21 plus 39; require two real adapters    |

### Recommended initial shape

Keep the current deterministic controller inside isolated cells while the customer-facing platform grows. This makes tenant administration testable without combining every tenant's execution state immediately. Separate immutable artifacts from host-local paths before promising portable tenants. Let an empirical second engine justify an engine seam; avoid a broad adapter framework designed from hypothetical engines alone.

```text
+---------------------------------------------------------------+
| People, IDEs, planning tools, client portals                    |
+------------------------------+--------------------------------+
                               |
                               v
+---------------------------------------------------------------+
| Shared control plane                                           |
| Identity + tenant registry + fleet placement + budgets          |
| Mission directory + authorized aggregate observations           |
+-------------------+----------------------+--------------------+
                    |                      |
                    v                      v
+---------------------------+  +---------------------------+
| Tenant cell A             |  | Tenant cell B             |
| Controller + work graph   |  | Controller + work graph   |
| OpenSpec artifacts        |  | OpenSpec artifacts        |
| Engine + AX execution     |  | Engine + private fleet    |
| Scoped memory + receipts  |  | Scoped memory + receipts  |
+-------------+-------------+  +-------------+-------------+
              |                              |
              v                              v
+---------------------------------------------------------------+
| Tenant-authorized immutable artifact storage                    |
| Source manifests + reports + histories + verification evidence  |
+---------------------------------------------------------------+
```

This is a target hypothesis. The present platform does not yet implement this control plane, fleet federation or general remote artifact layer. Shared aggregation should disclose only fields the viewer is authorized to see; the cells continue owning issue transitions and execution custody.

## Where I would place the first bets

The following is a judgment-based prioritization, not a market-validated score. “First” means a narrow experiment for learning, not shipping the entire numbered idea.

| Priority | Bet                                           | Why start here                                                   | Evidence required to continue                                                    |
| -------- | --------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 1        | **30: evaluation laboratory**                 | Makes bigger autonomy and architecture decisions measurable      | Held-out tasks distinguish routes and expose policy/recovery failures            |
| 2        | **01 + 02: tenant cells and membership**      | Directly tests the requested multi-tenant direction              | Ten disposable cells; multi-org users; isolation including streams and artifacts |
| 3        | **17: multi-repository campaigns**            | Produces a compelling customer outcome beyond another agent chat | One staged three-repository migration with partial-failure handling              |
| 4        | **09 + 10: mission canvas and decision room** | Makes the product understandable to a team                       | New participants understand status and resolve the right decision faster         |
| 5        | **21: a second engine**                       | Tests whether AbraCode's value survives separation from OpenCode | Equivalent custody and acceptance behavior for a supported workflow              |
| 6        | **28 + 08: portable evidence and restore**    | Establishes an enterprise trust story and enables hosting        | Readable restore without unsafe adoption of live resources                       |
| 7        | **06: agency edition**                        | Tests a focused buyer rather than an abstract platform           | Real design partners find client acceptance meaningfully easier                  |
| 8        | **41: design tournament**                     | A relatively contained way to try something genuinely different  | Blind evaluation beats one candidate enough to cover added cost                  |

The strongest dependencies are:

```text
01 Tenant cells --> 02 Membership --> 06 Agency edition
      |                  |
      v                  v
05 Budgets         07 Identity lifecycle

28 Evidence store --> 08 Restore --> 04 Private-fleet portability

30 Evaluation lab --> 23 Routing --> 43 Skill promotion
        |
        v
21 Second engine --> 41 Tournaments

25 Context graph --> 17 Campaigns --> 44 Modernization factory
                             |
                             v
                     46 Product evidence
```

Dependencies here describe useful sequencing, not a claim that every prerequisite must be fully built. For example, a campaign experiment can use a manually curated dependency map before an organization-wide index exists.

### Three possible experiment portfolios

| Portfolio                    | First bounded experiments                                       | What we learn                                                                                 | What we defer                                                    |
| ---------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **Commercial platform**      | 01/02 tenant prototype, 06 client portal, 05 basic usage ledger | Whether agencies or engineering teams value multi-tenant operation enough to adopt it         | Alternate runtime, general marketplace and federated contracting |
| **Engineering power tool**   | 17 campaign, 25 small impact graph, 30 evaluations              | Whether coordinated migrations are a distinctive, repeatable outcome                          | Full enterprise administration and arbitrary artifact workflows  |
| **Radical architecture lab** | 30 common fixture corpus, 21 second engine, one of 34/36/37     | Whether a different engine or stack actually simplifies the product while preserving behavior | A full rewrite and a promise of production parity                |

If choosing today, I would begin with **Engineering power tool**, with a narrow tenant-cell experiment alongside it. It demonstrates a larger outcome quickly while testing the platform direction. I would choose the agency route first instead if actual design partners already want client workspaces. I would keep the BEAM and Rust directions as bounded comparative prototypes until one proves it deletes meaningful complexity.

## A practical exploration sequence

Use the next exploration cycle for four reviewable outputs, without treating this report as authorization to implement them:

1. **One buyer and one mission.** Select either an agency managing client work or an engineering team running a cross-repository migration. Collect their actual acceptance and operating constraints.
2. **One common fixture corpus.** Freeze a small set of work, approval and failure scenarios so every proposed engine or stack is judged on the same behavior.
3. **Two vertical experiments.** Compare a tenant-cell mission on the current stack with one deliberately different bet, such as a second engine or a durable-workflow slice. Keep budgets and stop conditions explicit.
4. **One decision packet.** Record measured outcomes, code and operational complexity introduced or removed, failures and the recommended next product increment. Then use `openspec-propose` to turn the selected direction into a bounded change.

An initial timebox could be a few weeks of experiments, depending on staffing and access to design partners. It is not a delivery estimate for enterprise tenancy, distributed execution or a rewrite. The key decision is which customer outcome to prove first; the larger architecture should earn its place through that evidence.

## Sources

External links were researched on 3 December 2026. Documentation and product availability may change. The comparison uses official sources and avoids vendor performance claims as evidence of actual AbraCode results. Local links identify the inspected repository material; older verification records can describe historical versions, so current source and current specifications take precedence when they disagree.

### Product sources

- **C1:** [Cursor Automations][C1]; **C1b:** [multi-repository automation update][C1b].
- **C2:** [GitHub agent management][C2].
- **C3:** [Devin organizations][C3]; **C3b:** [custom roles and RBAC][C3b].
- **C4:** [Claude Code agent teams][C4], documented as experimental.
- **C5:** [OpenHands SDK][C5]; **C5b:** [enterprise deployment][C5b].
- **C6:** [Ona enterprise][C6].
- **C7:** [Warp orchestration][C7]; **C7b:** [Oz introduction and use cases][C7b].
- **C8:** [Factory Missions][C8].
- **C9:** [Sourcegraph Code Search][C9]; **C9b:** [Batch Changes][C9b].
- **C10:** [CodeRabbit Review][C10].
- **C11:** [Replit browser app testing][C11]; **C11b:** [Agent 4 design and collaboration][C11b].
- **C12:** [Linear agent platform][C12]; **C12b:** [human assignment and agent delegation][C12b].

### Technical sources

- **T1:** [Agent Client Protocol overview][T1]. Protocol capabilities must be negotiated; using ACP alone would not prove AbraCode's admission or custody guarantees.
- **T2:** [PostgreSQL row security][T2]. Row policies require deliberate role and connection handling; they are one part of a tenant isolation design.
- **T3:** [Temporal durable execution][T3]. Workflow history and replay do not remove external-effect uncertainty.
- **T4:** [Erlang/OTP design principles][T4]. Supervision trees structure process recovery; durable application semantics remain a design obligation.
- **T5:** [Phoenix LiveView][T5]. Relevant to the alternative server-driven interface experiment.
- **T6:** [Tokio graceful shutdown][T6]. Relevant to the Rust kernel experiment, not evidence that it is superior to Effect.
- **T7:** [Firecracker][T7]. A possible execution primitive requiring a complete surrounding adapter and operating design.

[C1]: https://cursor.com/changelog/03-05-26
[C1b]: https://prod.cursor.com/changelog/05-20-26
[C2]: https://docs.github.com/en/enterprise-cloud%40latest/copilot/concepts/agent-capabilities/choosing-and-delegating-agent-work/agent-management
[C3]: https://docs.devin.ai/enterprise/getting-started/organizations
[C3b]: https://docs.devin.ai/enterprise/security-access/custom-roles
[C4]: https://code.claude.com/docs/en/agent-teams
[C5]: https://www.openhands.dev/product/sdk
[C5b]: https://github.com/OpenHands/enterprise/blob/main/README.md
[C6]: https://ona.com/enterprise
[C7]: https://docs.warp.dev/platform/orchestration/
[C7b]: https://www.warp.dev/blog/oz-orchestration-platform-cloud-agents
[C8]: https://docs.factory.com/missions/overview
[C9]: https://sourcegraph.com/docs/code-search
[C9b]: https://sourcegraph.com/docs/batch-changes
[C10]: https://www.coderabbit.ai/review
[C11]: https://replit.com/blog/introducing-agent-3-our-most-autonomous-agent-yet
[C11b]: https://replit.com/blog/whats-changed-agent3-to-agent4
[C12]: https://linear.app/docs/agents-in-linear
[C12b]: https://linear.app/docs/assigning-issues
[T1]: https://github.com/agentclientprotocol/agent-client-protocol/blob/main/docs/protocol/v2/overview.mdx
[T2]: https://www.postgresql.org/docs/current/ddl-rowsecurity.html
[T3]: https://docs.temporal.io/durable-execution
[T4]: https://www.erlang.org/doc/system/design_principles.html
[T5]: https://phoenix-live-view.hexdocs.pm/Phoenix.LiveView.html
[T6]: https://tokio.rs/tokio/topics/shutdown
[T7]: https://firecracker-microvm.github.io/
