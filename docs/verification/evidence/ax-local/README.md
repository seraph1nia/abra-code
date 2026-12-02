# AX-local verification evidence

Stock AX and Studio v0.4.0-rc.2, bundled Substrate v1.0.0, Linux/Docker.

The memory feasibility JSON proves native Task suspension, actual cluster
stop/start, explicit retry after an upstream transient Forbidden, and original
process-memory continuation. It is not the final managed prompt/approval proof.
Subscription evidence records actual strict HTTPS streaming/tool calling, a
forced access-token refresh persisted in the PVC, and one proxy process. The
old Compose writer was stopped before the transfer; original volumes remain.

Studio reproduction: use the same private `KUBECONFIG`, run `ax studio --no-open
--port 18088`, create an owned Task through `tests/helpers/ax-studio-probe.ts`,
open its Activity and Logs tabs, enable Sandbox start-up, Suspend, observe
`AX_TASK_SUSPENDED` through the same captured custody, then explicitly Resume.
Close the task-owned browser session, observe `running: true`, and retire the
owned probe. Screenshots and snapshots show the actual Task, shared Workspace,
logs and suspended state. Studio requires no Abra UI change and is optional.
The task-owned Studio server and browser are closed after verification.

The feasibility, subscription and initial reconciliation records above are development probes; they do not authorize a different installation. This directory contains no private login, model key or administrator material.

## Final source verification

[Repository checks](repository-checks.json) retain the final `pnpm check` and
`pnpm test:all` results: 164 files passed, 733 tests passed and 2 skipped.
[The source manifest](final-source-manifest.json) identifies the tested source.
[Strict validation scope](strict-validation-scope.json) distinguishes the two
strictly valid changes and three affected specifications from preexisting length
warnings in unrelated main specifications.

[Native results](final-native.json) prove all 14 native scenarios across two
source-identical disposable runs, plus direct injection with LiteLLM absent,
subscription streaming/tool use and cluster recreation. The broad run passed
13 scenarios; lightweight delivery timed out while Review was running. Its
focused rerun passed in 206 seconds. The original summaries remain unchanged:
there was no uninterrupted full matrix pass.

The focused runner subsequently received signal 15 during gateway return. It
preserved its cluster/private state as designed. [Explicit finalization](interrupted-run-finalization.json)
records verified recovery of the latest exported state, retention of a private
backup, secret scanning and removal of the owned cluster, test processes, local
worker tags and private test state. The original interrupted summary remains
retained alongside this separate finalization record.

[Persistent enrollment](persistent-enrollment.json) records the versioned normal
Workspace, approved image and machine-produced writer/command qualification.
[Readiness](persistent-readiness.json) observes eight independent checks without
allocating a Task or calling a provider. A separate real streaming/tool request
passed with validated TLS. [Permanent backup](permanent-backup.json) records a
verified current-state backup outside the cluster and restart from the existing
PVC, with no initial seed replay.

[Retirement](retirement.json) identifies the two selected old resources stopped
only after replacement/recovery verification. Login/key volumes, backups, memos
and unrelated development services remain preserved.

AX owns platform and Task/Workspace/Gateway lifecycle. Abra retains issue state,
source import, assignments, admission, approvals, checks/Review, history and
delivery. Accepted rc.2/v1.0.0 limits include transient/slow native restart,
restored defaults requiring explicit enrollment/qualification, absent newer
Substrate fixes and no atomic expected-UID fencing against concurrent destructive
administrators. See the [operator guide](../../ax-native-execution.md).
