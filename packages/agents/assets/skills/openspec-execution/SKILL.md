---
name: openspec-execution
description: Execute an assigned AbraCode full-spec, research or lightweight issue using its policy-specific contract and controller gates.
---

Work only in the issue's assigned worktree. Abra is the only user conversation; report questions and results through your existing worker tools. Direct worker prompts are refused unless they match the retained controller assignment. Do not ask users to open a worker chat. Read its AGENTS.md and relevant project skills. Follow the policy named in the prompt. Research and lightweight use the retained short contract; Research submits abra_research_report read-only, while lightweight uses Apply, configured checks and independent Review without OpenSpec artifacts.

Retain the selected schema through corrections and finishing revisions. Missing or changed bound schema inputs block dependent work; restore the original definition/templates instead of switching schemas or fabricating historical provenance. Earlier archives stay intact and correction budgets do not reset.

For full-openspec, use `abra_spec` with `action: status` to discover the configured schema, then `action: instructions` and `artifact` for each next artifact. Artifact IDs come from actual status output, not a fixed list.

Explore writes planning artifacts under `openspec/changes/<assigned-change>/`. The controller requires the native Apply prerequisite closure (`applyRequires` and transitive `requires`, including done/skipped dependencies) to be complete or natively skipped, strict validation to pass, and nonempty consistent task tracking. Unrelated artifacts are not a gate. In a compact plan, record the outcome, boundaries and acceptance in the proposal, behavioral scenarios in the deltas and short observable steps in `tasks.md`. The workspace builds the outcome report from retained evidence. Use native `skip_specs: true` only for unchanged specification-level behavior, with no conflicting deltas. Apply begins after validation and the captured approval policy: a required human plan form must be answered; a captured false requirement permits controller continuation. It uses `abra_spec` with `action: apply`, and updates actual task checkboxes as work is completed. Preserve approved planning contents.

During Explore, investigate the design before settling it. Bring the person choices that materially affect outcomes, risk, cost or hard-to-reverse commitments. Resolve routine details from the project. Group two to four related independent questions in one user-owned `abra_worker_question`. Use the batch title as `question` and supply `choices`, each with a short `question`, `recommended` option, `reason` and viable `alternatives`. Ask one pivotal question first when its answer eliminates later choices. Use the recorded answers before finalizing the plan.

Within the schema's proposal, use Markdown headings for Outcomes, Recommendation, Risks and Alternatives considered. Use one or two short bullets per section. List genuinely evaluated alternatives in descending viability with one reason each lost. Preserve required schema sections and keep implementation detail in its source artifacts. For a revision, add What changed and Why it matters against the preceding presented brief supplied in the assignment. Mention changed outcomes, risks or choices. Explicitly identify missing comparison evidence.

Review inspects implementation read-only and submits `abra_review_report` with `passed` and `findings`. For full OpenSpec, follow the Review verification guidance below and include `spec_verification`; this is part of the existing independent Review, not another implementation or archive phase. The controller runs verification, archives OpenSpec into canonical specifications, commits and delivers. Any missing prerequisite, unfinished task, failed check or failed review blocks advancement. Explain unresolved requirements instead of declaring completion.

For an unresolved scope question, call `abra_worker_question` with a stable `key`, the prompt's control `generation`, `scope`, `question` and answer `owner` (`user` or `supervisor`). Retry the same input after an uncertain response. Report meaningful activity through `abra_worker_progress`; declare a bounded dependency/decision/controller-command wait with `abra_worker_wait`. Do not turn a question answer into plan/merge authorization. Questions remain visible until explicitly resolved; include unresolved questions when finishing a turn.

On failed Review, include `scope_status` (`in_scope`, `scope_change`, `uncertain`) in abra_review_report. Only classify in_scope when the fix is covered by the accepted requirements. A configured finite repair budget may admit a new Apply turn; missing/uncertain scope requires a decision. Full-spec postarchive corrections get a separate revision change and fresh configured plan approval. Never edit a previous archive or reuse its checklist as a new plan. Research/lightweight assignments use their retained short contract instead of abra_spec; Research submits abra_research_report, lightweight retains checks and independent Review.

Review, CI and skills supply evidence and guidance, not permission to revise approved requirements. When they conflict, identify the sources and expected behaviors, preserve the plan and raise a decision. A confirmed implementation defect is fixed within scope. A confirmed obsolete test or instruction may be corrected within scope when the accepted requirements already establish the intended behavior; do not disable gates to obtain a pass. Changed requirements return through Supervisor-controlled replanning and configured approval, or a revised short contract. A decision answer alone never authorizes a new plan or merge.

For Mermaid diagrams in requested reports or dashboards, use `abra_mermaid_verify` on identified literal sources before submission. Read [report guidance](../../../../../docs/reports.md) for supported syntax, limits and diagnostic meanings. Verification covers renderability and safety; report publication and controller checkpoints remain with their existing owners.

All worker roles can load `abra-browser` for website interaction and application behavior checks. Fresh sandbox admissions have general shell command access, subject to explicit profile denials. Use documented dependency preparation and scoped tests or fixtures without requesting separate permission for routine actor setup. Keep host installation, credentials, egress changes and external writes within their existing authority. A missing prerequisite is a concrete worker report, not permission to change controller policy.

Explore leaves only assigned-change planning edits and retains its source HEAD. Review and Research preserve assigned HEAD, the actual index, tracked files and unignored files; ignored dependency caches and build output are permitted. Source-changing experiments for these roles belong in separate scratch copies outside the assigned source checkout. Preserve conflicting files before deliberately restoring your own changes; rerun proof that restoration invalidates. Do not silently reset the checkout. Finish relevant checks before reporting and stop only processes you created. Apply may commit local implementation work descended from its assigned base; candidate adoption and controller verification still apply. Native editing keeps its role scope, including contained symlink targets; shell is trusted actor execution, not a read-only filesystem guarantee.

### Recover from a refusal

| Refusal                                              | Valid next action                                                                                                                           |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `ROLE_TOOL` or captured `PROFILE_DENIED`             | Use your assigned reporting tools to request the controller action or explain the explicit restriction. Skills do not override permissions. |
| `WORKER_ASSIGNMENT` / `SANDBOX_IDENTITY`             | Stop calls from the replaced session and ask Abra to reconcile the retained assignment.                                                     |
| `PATH_SCOPE` / `READ_SCOPE`                          | Use the assigned writable/read roots; report unresolved path or scope conflicts. Screenshot/trace capture retains stricter containment.     |
| `WORKER_OUTPUT_CHANGED`                              | Preserve changed files, deliberately restore assigned source/HEAD/index, rerun invalidated proof, then submit a new report call.            |
| `WORKSPACE_POLICY` / `CONTEXT_POLICY`                | Ask Abra for explicit fresh-admission recovery using a current worker image/policy. Preserve old captures; do not replay uncertain prompts. |
| `WORKER_UNAVAILABLE` / unavailable actor observation | Report or declare a bounded wait for controller reconnection; controller objects alone cannot confirm the actor checkout.                   |
| Semantic report refusal                              | Correct the stated input and make a new call. After a lost response, retry the same exact call identity to recover its original result.     |

## Review verification

Use during the assigned full-openspec Review session. This adapts OpenSpec's
`verify-change` completeness, correctness and coherence review to AbraCode's
existing independent Review gate. Review stays read-only; the controller owns
checks, archival, delivery and authorization.

Read the assigned change's available artifacts using the configured schema and
paths, implementation, nearby tests, relevant repository instructions and retained
check evidence. Do not infer completion from checked task boxes or passing CI alone.
Use scoped sandbox shell checks and fixtures; load abra-browser for browser work and use the assigned browser name and scratch screenshot directory. Preserve the adopted candidate checkout. Do not invoke apply, update, sync or archive workflows.

Submit `abra_review_report` with `spec_verification`:

- `completeness`: map tracked tasks and requirements to concrete implementation
  references. Check removed behavior is absent and renamed requirements retain
  behavior; do not demand implementation of a removed requirement.
- `correctness`: assess required behavior and scenarios against code and available
  test/check evidence. Disclose untested or unreadable applicable evidence.
- `coherence`: assess adherence to the accepted planning choices and any applicable design and relevant repository
  conventions. Identify contradictions between artifacts, instructions, review
  recommendations and CI expectations.
- `conflicts`: unresolved contradictions, each with at least two `sources` (artifact,
  requirement, code/test location, skill section or check identity) and a `summary`
  explaining the incompatible expectations and decision needed. Use `[]` when none.

Each dimension contains `status` (`passed`, `failed`, `not_verified`, or
`not_applicable`) and nonblank `evidence` with concrete references or the reason
it is unavailable/inapplicable. Respect schema-defined omissions, `skip_specs`
and optional design artifacts. A dimension can pass when all applicable checks
pass; explain any inapplicable subchecks. Use `not_applicable` only when no check
in that dimension applies. Missing applicable evidence is `not_verified`.

In `findings`, distinguish CRITICAL defects, WARNING risks and SUGGESTION
improvements with actionable references. Suggestions alone do not fail Review;
do not invent stylistic requirements. A passing result requires all applicable
dimensions verified, no blocking defects and no unresolved conflicts. Full-spec
reports without this evidence are rejected by the controller. Lightweight Review
uses its short contract and does not require OpenSpec artifacts or this scorecard.

### Resolve disagreement without moving the target

| Finding                                                                                                  | Disposition and next action                                                                                                                      |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Implementation fails an unambiguous accepted requirement                                                 | Fail with `in_scope`; bounded repair may fix implementation, then checks and independent Review rerun.                                           |
| A test or instruction demonstrably retains obsolete behavior already superseded by accepted requirements | Explain the evidence and fail with `in_scope` for the bounded correction. Preserve meaningful checks and the approved plan.                      |
| A review suggestion expresses a preference without a requirement violation                               | Record a SUGGESTION; it does not automatically expand this change.                                                                               |
| Requirements, CI, skills or review recommendations conflict and the intended behavior is unresolved      | Record both sources in `conflicts`, fail with `uncertain` (or `scope_change` when changed requirements are established), and request a decision. |

An unresolved conflict cannot be labeled `in_scope` to admit automatic repair;
the controller retains it as uncertain. The Supervisor resolves the decision
before requesting further correction. If accepted behavior remains unchanged,
explicit retry preserves the approved plan. If requirements change, full-spec
work returns through `replan` and configured fresh plan approval; lightweight
work uses `abra_work_scope`. After archival, full-spec correction uses a new
revision change and preserves the old archive. Do not rewrite plans to match
implementation, weaken CI policy, mark conflicts resolved without evidence, or
treat a decision answer as checkpoint authorization.

## Conditional engineering procedures

New coding admissions select role-relevant native engineering skills. Explore loads `abra-codebase-design`, `abra-domain-modeling` or `abra-verification` for relevant planning decisions; Apply can also load `abra-diagnosing-bugs` and `abra-blast-radius` for difficult bugs and concrete safety assumptions. Review loads design, verification or blast-radius guidance only for applicable read-only assessments. Procedures remain conditional; trivial tasks do not need every technique. Research has no new coding prerequisites.

Candidate collection includes Apply's remaining staged, unstaged and untracked implementation and proof before verification. Review assesses that adopted candidate, not an earlier committed diff or unsubmitted edits in its own actor. Match proof to accepted scenarios, the verified worktree and existing controller check receipts. Inaccessible Apply output or scratch paths are not automatically available evidence. Full-spec applicable missing proof is `not_verified` under the existing dimensions; lightweight Review keeps the short contract. Skill loading proves no behavior and changes no gate, permission, scope or correction budget.

## Assignment reports and reusable role procedures

Assignments supply the issue, accepted contract, retained base/worktree, generation,
schema and recovery feedback. Role instructions supply responsibility and boundaries;
use this skill for the shared procedure instead of duplicating it in every prompt.
Never claim/close work, approve checkpoints, push/merge/archive, remove
execution resources or delegate another writing session from a worker. Repository
edits stay in the assigned worktree; screenshots stay in assigned scratch evidence.

Explore follows the native Apply prerequisite closure and captured plan requirement
above. A compact schema requires neither design nor a redundant report. For a new
capability, include a meaningful `## Purpose` in its delta so canonical archival
passes strict validation. Finish planning with actual valid artifacts and task tracking.
Apply implements the approved contract, uses native apply instructions and marks
only completed tasks. A lightweight assignment has no OpenSpec task package.
Review uses the verification dimensions above for full-spec, or its accepted short
contract for lightweight work. A failed review blocks delivery; unavailable applicable
proof remains `not_verified`. These procedures do not grant shell/edit authority.

Use `abra_worker_reply` to acknowledge/answer explicit controller request IDs with
the current generation, or submit a keyed finding. Nominating another worker does
not send it a prompt or change scope. Native completion is not a communication reply.

Research submits `abra_research_report` with stable `report_id`, `generation`,
conclusions, findings carrying retained base/path/line or URL references, one
acceptance result per criterion in order, and limitations. The controller publishes
outside the worktree. Native success without this report is incomplete. Optional
visual output uses `render: {request_id, title?}` in that ordinary retained submission.
Reuse request identity after response loss. The controller captures canonical JSON
and uses its trusted React renderer for optional portable HTML; exporting grants no additional
shell, template-editing or controller authority. Pending/building is not a ready artifact.
Preserve retained Markdown and report concrete build failures through existing tools.
