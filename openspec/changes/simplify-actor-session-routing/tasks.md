# Tasks

## 1. Assignment ownership

- [x] 1.1 Make each execution identify its writer workspace and role assignments durably. Resolve browser reads, prompt delivery, repair and cleanup from those records. Remove competing ownership fields and route records, or derive any required lookup from the assignment. Demonstrate that a lost reply and controller restart recover the original Apply prompt exactly once.
- [x] 1.2 Enforce actor identity through request delivery and assignment generation through result acceptance. Replace an actor under the same name between lookup and delivery. Demonstrate rejection of an otherwise valid native write, including session creation, and rejection of late results. Show the blocker and recovery action when routing cannot guarantee identity.

## 2. Active connections and worker reports

- [x] 2.1 Reuse one authenticated official client and observer per active assignment. In a quiet disposable run, show that routine reads share a client and that the half-second mailbox/context polling loop is gone. Drop an event on a connected stream, disconnect during a refresh, and lose a report acknowledgement. Confirm bounded recovery with one visible report and one receipt.
- [x] 2.2 Race pause with refresh and reconnection. Confirm that pending operations drain, the observer closes, another issue progresses, and inspection sends no request that could wake the actor. Explicit resume reconnects to the recorded workspace and session.
- [x] 2.3 Give each retained Abra-specific worker method a concrete input and output contract. Remove wrappers that only duplicate native operations. Verify that malformed payloads and stale bindings cannot update a candidate, receipt or approval.

## 3. Issue-base diff

- [x] 3.1 Exercise the pinned server's real actor boot order. Test one actor-local location reload after Git import and before the first user session. Compare native issue-base paths, statuses and patches against known Git content for clean, untracked, staged, shell-edited, and committed-plus-working states. Verify role registration, mailbox operation and subsequent sessions still work.
- [x] 3.2 Remove the custom workspace comparison if that probe passes every case. Otherwise retain the smallest correct comparison inside the actor and record the failing case in the API evidence. Show distinct task and session diffs, timestamped paused results, explicit unavailability and retained revision reads in Work.

## 4. Product verification

- [x] 4.1 Run the lightweight and OpenSpec browser journeys against disposable repositories and the recording forge with host checkout creation disabled. Together they must show live untracked edits, pause/resume, restart with one Apply prompt, separate writer and candidate-bound verifier/Review actors, actual PR URL and reviewed head, separate merge authorization, and retirement. Save browser views and receipts using the [verification recipe](../../../docs/verification/README.md).
- [x] 4.2 Remove tests whose premise is a host task checkout. Keep focused coverage for the new failure cases and run the finished change through `pnpm check` and `pnpm test:all` as required by [AGENTS.md](../../../AGENTS.md).
