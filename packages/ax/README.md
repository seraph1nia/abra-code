# AX client

Private workspace for the pinned AX protocol and Task operations. It depends on
contracts and transport libraries; it does not depend on runtime, apps or operator
administration.

- `@abracode/ax`: `connectAx` acquires a client with a supplied HTTPS origin and
  current TLS identity. `scopedAx` releases it with the Effect scope. Importing the
  module performs no descriptor, credential or network IO; acquisition validates
  the pinned descriptor and returns `AxTransportError` on failure.
- `@abracode/ax/tasks`: `TaskOperations` verifies retained installation, Task and
  actor identity before lifecycle changes. It retries bounded reads only. An
  uncertain mutation preserves custody and requires reconciliation.
- `@abracode/ax/resources` and `/values`: shared resource schemas and protocol
  projections. `/release` exposes pinned release data. Named `/protocol/...`
  exports expose the generated schemas required by callers.

Runtime owns launch intent, qualification admission, assignments, approvals and
archive policy. `runtime/src/operator/ax` owns enrollment, endpoint certificates,
platform grants and administrator CLI composition. See [protocol generation](src/protocol/README.md).
