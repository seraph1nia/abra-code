# Reconcile the completed OpenSpec backlog

## Outcome

Contributors can read the main specifications to learn the supported behavior. Completed changes with fully reconciled deltas move to the archive, and each remaining completed change has a specific unresolved dependency or conflict.

## Scope and choices

- Take a fixed inventory of already-completed changes at the start of this work. Track predecessor and replacement requirements by capability and requirement title. Apply uncontested groups first. Use the supported sync/archive workflow and preserve history. Keep pending implementations, partially completed changes and current proposals outside the archive until their own conditions hold. [OpenSpec ownership](../../../docs/openspec.md)
- Resolve known ordering hazards explicitly: external Memos to [local Ideas](../migrate-to-local-ideas/proposal.md) to [current intake](../consolidate-work-inbox-and-idea-rules/proposal.md), automatic diagrams to the [new report default](../clarify-decision-evidence-and-report-handoffs/proposal.md), and pilot/reminder requirements superseded by the new cleanup plans. A proposed replacement acquires authority only after acceptance and implementation. Unsettled product conflicts stay visible with their source and decision needed.
- This is a one-time repository maintenance change. Existing product behavior, generated workflows and contributor toolchain stay under their present owners. New feature rules belong to the change introducing them.

## Acceptance

For every change in the starting cohort, identify its archive location and reconciled capabilities or the exact unresolved blocker. Validate the main specs and archive order. Trace replaced requirements across capability names. Explicitly retire or block the old private-notebook connection requirement before declaring Ideas reconciled. Spot-check current Ideas, report diagrams, campaign and reminder behavior against the owning implementation and landed changes. A second inventory must explain every remaining completed entry.

## Capabilities

No new or modified product capability. Use the schema's native skip_specs flag for this maintenance change.
