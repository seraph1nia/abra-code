# Make the first task and the return to work understandable

## Outcome

A developer can ask Abra a question immediately, connect a repository when they want managed work, finish a small fix, step away, and come back to the decision that needs them. Chat, Work, and Inbox provide three ways into the same task evidence and decision.

The [product comparison](../../../docs/design/abra-next-level-exploration.md#competitor-comparison) argued for easier handoff between conversation and work. The [mission pilot](../../../docs/verification/mission-pilot-results.md#canvas-comparison) verified navigation with zero independent human participants. Measure whether an operator can find the right action as well as whether the link works.

## Scope and choices

- **Release 1 — first verified result.** Keep zero-repository Chat available. Show the next prerequisite for the chosen workflow in Chat and Work using the existing [doctor](../../../packages/runtime/src/cli/doctor.ts), [AX diagnostics](../../../packages/runtime/src/sandbox/ax-doctor.ts), and [admission rules](../../../packages/runtime/src/workflow/readiness.ts). Give an actionable alternative when Chat or its model is unavailable. Reuse authorized setup actions.
- Make Attention the human Inbox. Chat announcements, Inbox items and Work open the task's current question beside its evidence. Give generic permissions their existing editor. Keep GitHub sourcing, private Thoughts, task tabs, links and drafts reachable. Before release, exercise the [interrupted approval from the workflow review](../../../docs/design/workflow-review/index.html). If a reserved answer and a native answer conflict, the controller must keep the dependent action gated and show a recovery path.
- **Release 2 — step away and return.** Start with the single-operator web workspace. An explicit Away interval quiets proactive web interruptions across that operator's tabs. Questions remain accessible and native supervision continues under its configured policy. Team workspaces retain their existing notification behavior. Personal absence in a shared conversation needs a separate delivery design. [Attention delivery](../../../packages/runtime/src/workflow/attention.ts) · [Team verification](../../../docs/verification/team-workspaces.md)
- Extend the [existing briefing](../../../openspec/changes/unify-work-briefing/proposal.md) with outcomes evidenced during the explicit interval and actions open now. Ordinary catch-up keeps its present meaning. Defer bulk backlog grooming, named threads, scheduled briefings and delegated lead grants. Each can ship independently.

## Acceptance

Release 1 can ship when an operator can ask a question before connecting a repo, resolve a real setup blocker, inspect independent checks and Review for a lightweight fix, and finish it from the bound decision. For Release 2, leave with two items in flight. One finishes and the other needs a decision. Restart, return from a fresh tab, identify the outcome and blocker, inspect the evidence, and authorize the exact action through delivery and safe retirement. Record whether a first-time operator can do this unaided alongside the automated evidence. [Verification recipe](../../../docs/verification/README.md)

## Capabilities

- Modified [repository-configuration](specs/repository-configuration/spec.md) adds workflow-specific readiness guidance.
- Modified [work-visibility](specs/work-visibility/spec.md) unifies human decision entry points and adds an interval briefing.
- New [operator-presence](specs/operator-presence/spec.md) defines explicit single-operator web absence and return.
