# Tasks

## 1. Make verification continuation explicit

- [x] 1.1 Trace explicit Advance, Resume, Retry and background reconciliation to their current effects. Record the cases where the trigger changes the decision, including uncertain admission and blocked Review.
- [x] 1.2 Implement one exhaustive pure TypeScript function over the supported stage, condition, trigger and evidence. Return the next action with its reason. Route the existing entry points through it and delete the superseded decision branches. Keep Effect at the I/O boundary and recheck ownership and revision before committing.
- [x] 1.3 Exercise the decision table cheaply and cover intentional trigger differences through the real controls and reconciler. Include incomplete specification evidence, in-scope review failure, scope conflict, suspended session, pending stop, stale completion and lost admission acknowledgement.

## 2. Make a missing answer actionable

- [x] 2.1 Replace automatic response-only turns for workers and leads with one persistent, actionable incident per unanswered required request. Preserve the request and positive reply evidence, and distinguish an unobserved outcome from a confirmed missing answer.
- [x] 2.2 Route an explicitly requested follow-up through existing authorized admission. Bind it to the original request, validate generation, role and capacity, and settle races with late answers and duplicate submissions. Retrying an uncertain submission must retain its identity.
- [x] 2.3 Restart during an omitted reply, observe repeatedly in each supervision posture, then request a follow-up and deliver a late reply. Verify one incident, zero unsolicited prompts and one accepted answer. Reconcile reminder-specific lead instructions, budget displays, verification exercises and predecessor deltas. Preserve unrelated diagnostics and code-correction budgets.

Background reconciliation preserves a blocked Review. Resume keeps retained
evidence and rechecks it. Retry may invalidate the evidence and correct Apply,
repeat checks for incomplete specification verification, or refuse a live scope
conflict. Explicit checkpoints observe native completion without replaying
uncertain admission. The controller and decision-table regressions exercise
these distinctions, including pending stop, stale evidence and suspended
sessions. The native lead journey passed across restart with one incident and
one explicit follow-up. Worker entry-point tests also passed against SQLite.
