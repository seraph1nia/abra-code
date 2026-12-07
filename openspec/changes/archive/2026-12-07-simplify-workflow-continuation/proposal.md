# Make workflow retry and missing replies predictable

## Outcome

A developer can tell what Retry will do from the verification stage, its current condition, the trigger and the evidence. A missing required reply surfaces once for a human or Abra to act on explicitly.

## Scope and choices

- Use an exhaustive, pure TypeScript decision function for the verification continuation slice. Keep stage and condition distinct in its input. Apply it from explicit controls and background recovery wherever the same decision arises. An explicit checkpoint may act on verified completion but only observes an uncertain prompt. Background reconciliation may recover admission under the original identity. A blocked Review requires explicit Retry or separately authorized correction. Effect owns I/O and checks ownership again at commit. Delete the superseded branches in [advance/resume](../../../../packages/runtime/src/workflow/advancement.ts) and [recovery](../../../../packages/runtime/src/workflow/execution-recovery.ts). The existing transition table still guards persisted writes.
- Plain TypeScript fits a bounded decision over known inputs. Revisit [XState](https://stately.ai/docs/xstate/v5/persistence) if several interacting nested states need simulation and a chart would replace executable decisions. Revisit [Effect Workflow](../../../../packages/runtime/node_modules/effect/src/workflow/WorkflowEngine.ts) if durable waits and replay can replace a specific persisted operation end to end. Both would add ownership questions here. Preserve one persisted execution and its current identities.
- Remove automatic response-only reminders for workers and leads in every supervision mode. Keep original request correlation, typed replies, explicit follow-up, and idempotent admission. Separate operational incidents from normal waits. Supersede the unarchived [reminder requirements and fault exercises](../../harden-operational-maturity/proposal.md) when integrating the specs. Keep automatic code corrections and unrelated diagnostic budgets under their existing owners. Use the fresh-format cutover for earlier reminder records. Reopening an installation created by this release still preserves every accepted request and reply.

## Acceptance

Exercise failed in-scope Review, incomplete spec evidence, a scope conflict, pending stop, suspended-session resume and stale completion through their actual entry points. Restart after a required reply is missing. Repeated observation creates one actionable incident and zero new prompts. An explicitly requested response-only follow-up cannot repeat the substantive task or settle a different request.

## Capabilities

- [execution-coordination](specs/execution-coordination/spec.md) specifies continuation by stage, condition and trigger.
- [agent-messaging](specs/agent-messaging/spec.md) specifies explicit missing-reply recovery. The [native-supervision](specs/native-supervision/spec.md) and [operational-verification](specs/operational-verification/spec.md) deltas replace the unarchived automatic-turn budget and its omitted-reply exercise.
