# Qualify AbraCode's agent runtime foundation

## Outcome

Give maintainers an evidence-backed decision on OpenCode server hosting versus its embedded SDK, and whether ACP, AHP or Pi Durable would remove enough owned complexity to justify adoption. The initial recommendation is to retain OpenCode client/server and qualify the embedded SDK first; this is a hypothesis, not a migration commitment. See the [assessment and source inventory](runtime-assessment.md).

## Scope and choices

- Evaluation only: a disposable server/SDK comparison and a recorded decision. Production launch, storage, sessions, worker actors and client compatibility stay unchanged. A resulting migration needs a separate proposal.
- Compare the central Supervisor host and remote worker execution separately. Embedding the central host cannot remove the actor transport. The controller already runs inside an OpenCode plugin, so server hosting does not currently isolate the controller from the central agent runtime.
- Evaluate ACP as an agent interface, AHP as client/session synchronization, and Pi Durable as a replacement harness. Include their added host responsibilities, not just prompt/stream support. Distinguish ACP v1 implementations from v2 preview guarantees.
- Preserve controller-owned admission, authorization, generation, stopping and delivery evidence in the comparison. SQLite owns work; OpenSpec owns plans/tasks; Substrate/AX owns actor execution. No new runtime abstraction or second workflow authority is included.

## Acceptance

- A versioned comparison maps every material current dependency to a supported equivalent, extra Abra-owned mechanism, or explicit gap; claims distinguish source inspection from executed evidence.
- First identify a plausible deletion or operational improvement compatible with required clients. Without one, record retain-server and stop. Otherwise, a disposable SDK/server comparison proves or disproves durable admission, pause/restart, role enforcement, retained forms/history and shutdown. It explicitly configures persistent storage: the [2.3.0 SDK defaults to memory](https://github.com/anomalyco/opencode/blob/v2.3.0/packages/sdk/src/internal/host.ts).
- The decision records compatible client/actor topology, actual complexity and operational changes, and conditions that would reverse the recommendation. Unsupported or inconclusive results justify retaining the current foundation. No migration is required to complete this change.

## Capabilities

None added or modified. `skip_specs: true` records that qualification changes no specification-level product behavior. Existing [native supervision](../../specs/native-supervision/spec.md), [worker policy](../../specs/worker-policy/spec.md) and [execution coordination](../../specs/execution-coordination/spec.md) remain the acceptance constraints.
