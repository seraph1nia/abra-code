# Tasks

## 1. Worker evidence and retirement

- [x] 1.1 Preserve complete native messages in resumable, identity-bound pages; prove restart recovery and long-content preservation.
- [x] 1.2 Read all retained visible history through bounded session-bound pages without native access; preserve legacy excerpt fallback.
- [x] 1.3 Capture during active observation and confirmed native stop; invalidate on resume and block shared-actor deletion until every session has a validated final receipt, with explicit retry recovery.

Hint: `message.list` rejects order with a cursor. Native messages have schema-encoded timestamps; preserve the canonical native wire representation, not the excerpt projection.

## 2. Disposable native acceptance

- [x] 2.1 Provide one command that owns bootstrap, image/template publication, serial probes/journeys, retained results and verified cleanup on success, failure and termination.
- [x] 2.2 Document prerequisites, provider selection, evidence and recovery; exercise the runner and native history/retirement contract on disposable resources.

## 3. Verification

- [x] 3.1 Pass focused recovery/ownership/failure tests, strict OpenSpec validation, pnpm check and pnpm test:all; retain final evidence and limitations.
