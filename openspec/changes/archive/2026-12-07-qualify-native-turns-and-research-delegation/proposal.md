# Use OpenCode's session evidence and qualify delegated research

## Outcome

Determine which worker-turn facts the pinned OpenCode server can establish directly and remove the corresponding local inference where proved. Independently determine whether a native subagent can answer a bounded research subquestion under its parent's scope.

## Scope and choices

- Compare the [2.3.0 sequenced session log](../../../../packages/runtime/node_modules/@opencode/client/dist/effect/api/api.d.ts) with the [existing observer](../../../../packages/runtime/src/opencode/session-observer.ts) through central and [AX actor connections](../../../../packages/runtime/src/sandbox/runtime.ts). Enqueue and delivery identify a message. Terminal events identify a session. Qualify admission, cancellation and assignment completion separately. Match the original payload, attachment set, session and message identity before treating admission as proved. A cursor gap, truncated page or disconnected stream gives an unknown outcome. Adopt only facts that close a concrete inference path. Keep cursors bounded and avoid storing transcript copies.
- In a disposable Research assignment, exercise a real [native subagent job](../../../../packages/runtime/node_modules/@opencode/schema/dist/job.js) for one explicitly requested, read-only subquestion. Start with a child-only finding and demonstrate retrieval through the parent's supported native task result. A job listing or controller-side reading of the child transcript is insufficient. Verify parent/child identity, tool restrictions and interruption of a live child. Job discovery alone does not demonstrate delegation. The child supplies attributable findings to its parent. The managed Research worker still submits the [retained report](../../../specs/work-policies/spec.md). Explore, Apply, independent Review, approval, delivery and closure keep their current controller ownership.
- Production log adoption is conditional per fact. Research is a qualification experiment with a recorded adopt-or-decline recommendation. Production delegation would require its own role-policy change. This experiment runs on the existing server independently of the [host/SDK comparison](../../qualify-agent-runtime-foundation/proposal.md). That separate comparison owns whether a host change can retire the [Node lock holder](../../../../packages/runtime/src/storage/lock.ts) while preserving cross-process crash release.

## Acceptance

Compare native observations under response loss, two inputs in one turn, cancellation during consumption, truncation or compaction, and restart before report. Record uncertainty, reads and code retired. A delegated-research result must demonstrate restricted child execution, scoped findings and confirmed stop of descendants before release. If an interface cannot establish these properties, record the gap and keep the supported path.

## Capabilities

- [native-supervision](specs/native-supervision/spec.md) defines the evidence needed to use native observations and the authority of research findings.
