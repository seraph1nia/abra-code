# Show which revision the evidence supports

## Outcome

A developer opening a revised plan or merge approval can identify what changed, which evidence covers the target, what is uncertain, and what answering will release. A colleague receiving a generated report can understand the captured result and its limits from the offline file.

## Scope and choices

- Build on the shared decision reader in [simplify-operator-workspace](../simplify-operator-workspace/proposal.md) once its Release 1 reader is available. That change owns Inbox, navigation, response recovery and the return briefing. This follow-up adds the relationship between the decision target, its retained predecessor and the evidence for each. Use the [plan brief](../../../packages/runtime/src/openspec/plan-brief.ts), [candidate comparison](../../../packages/runtime/src/visibility/detail.ts) and [verification reader](../../../apps/web/src/presentation/verification.tsx). A predecessor means the recorded predecessor for this task and decision, independent of anyone’s browsing history.
- Lead new controller-composed reports with the evidenced outcome or current state, check status and material gaps. Put supporting history and excerpts behind disclosures. Include diagrams when requested or supplied by research. This revises the [earlier fallback requirement](../enable-mermaid-rich-reports-and-dashboards/specs/report-template/spec.md) that currently supplies two automatic diagrams. Apply the new default to fresh generation only. The earlier requirement still lives in an unarchived delta. Sync that requirement into the main spec before syncing or archiving this replacement. [Report composition](../../../packages/runtime/src/reporting/visual-reports.ts) · [Capture](../../../packages/runtime/src/reporting/report-snapshot.ts)
- Reuse existing AG-UI observation, A2UI components, native approval forms and [JSON/offline HTML export](../../../docs/reports.md). Abra keeps the existing [Express authoring skill](../../../packages/agents/assets/skills/express/SKILL.md) for ad hoc visual questions. Dedicated PDF output, a UI specialist, new catalog primitives and dashboard expansion are deferred.

## Acceptance

Exercise a revised plan, a merge candidate with an earlier passing check, and a missing predecessor. In each case a reader can trace the displayed claim to its revision before answering. Open a new report offline after the source changes and compare it with a pre-change snapshot. If verification and Review both passed on A, their agreement alone cannot establish that B passed. Test this in the reader and in offline HTML. If two plan fingerprints differ but their bounded excerpts are identical, show the comparison limit. Compare the parent reader with the follow-up on matched decisions using independent operators, scoring revision, applicable evidence, uncertainty and consequence. The [mission pilot](../../../docs/verification/mission-pilot-results.md#canvas-comparison) provides an evaluation precedent and records zero independent participants.

## Capabilities

- Modified [work-visibility](specs/work-visibility/spec.md) adds revision comparisons to the shared approval reader.
- Modified [report-template](specs/report-template/spec.md) defines the concise generated handoff and revises diagram selection.
