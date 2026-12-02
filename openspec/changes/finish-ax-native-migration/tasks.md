# Tasks

## 1. Make the execution contract AX-only

- [x] 1.1 Authored configuration and supported saved configuration use one AX environment; removed direct/private-template formats are rejected without fallback, field stripping, migration or resource access.
- [x] 1.2 Provisioned writer, verifier and setup resources require complete AX custody and profile identity; pending preparation remains representable before allocation. Missing custody and mixed obsolete fields fail through bounded record diagnostics without rewriting stored bytes.
- [x] 1.3 Connections, assignments, provisioning, inventory, verification and reset operate on the required AX resource contract with no legacy environment union, template identity or prior-version drain path. Existing source, assignment, approval and uncertain-operation evidence retains its meaning.
- [x] 1.4 Ordinary fixtures describe valid AX resources, obsolete compatibility-only scenarios are removed, and focused tests distinguish unsupported records from current AX restart, history and custody behavior.

Optional hint: [storage contracts](../../../packages/runtime/src/storage/contracts.ts), [configuration contracts](../../../packages/runtime/src/config/contracts.ts) and [assignment identity](../../../packages/runtime/src/sandbox/assignments.ts) currently carry the old optional/union shapes. [Record scanning](../../../packages/runtime/src/storage/store.ts) already has bounded unavailable-record diagnostics; avoid building a replacement legacy reader.

## 2. Native setup disposition

The user selected [adopt-ax-local-lifecycle](../adopt-ax-local-lifecycle/tasks.md) as the sole owner of remaining platform work. The previous tasks are superseded, not reported as implemented:

- Former 2.1's v1.0.1 release wiring is superseded by successor 1.2's AX-bundled v1.0.0 release/provenance contract.
- Former 2.2 and 2.3's prepared-cluster installer/enrollment are replaced by successor 2.1–2.4's stock AX-local setup, native-pool enrollment and default-grant preservation. Remove their competing implementation when replacing it.

## 3. Qualify actual persistent inputs and diagnose readiness

- [x] 3.2 A successful receipt binds all relied-upon Workspace/profile, Gateway specifications/identities, enrolled principal and the finite named policy declarations specified by the AX access-policy scenarios. Routine scoped reads compare identities/content fingerprints; changed, recreated or unobservable inputs fail admission before Task creation. Secret-value rotation behind an unchanged approved reference remains supported. Command-only qualification records its actual Gateway selection, including explicit absence.
- [x] 3.4 Doctor reports bounded independent AX setup/access/identity/shared-resource/qualification results, distinguishes unavailable observations from verified readiness and exits unsuccessfully for blockers. Its positive and negative checks allocate no Tasks, admit no prompts, resume nothing and read no model secrets.

Native probe generation and failure/interruption/sentinel cleanup from former 3.1 and 3.3 remain required and are owned by successor 5.2, with native lifecycle coverage in 4.1–4.4. These pending outcomes were transferred without completion credit.

Optional hint: [current qualification admission](../../../packages/runtime/src/sandbox/ax.ts) binds Workspace/profile evidence but selects Gateway separately. A test that qualifies Workspace W then substitutes Gateway G2 must refuse before CreateTask. Existing [native qualification](../../../packages/runtime/tests/extended/ax-native-qualification.test.ts) and [operations](../../../packages/runtime/tests/extended/ax-operations.test.ts) exercise useful platform behavior; persistent qualification must not treat a disposable fixture receipt as authorization for different inputs.

## 4. Establish one current operational and specification story

- [x] 4.1 Current configuration/examples/schema and history/reset guidance describe required AX custody, the fresh-state compatibility break and retained preview/native transport; comparison evidence remains historical. Final operator/platform/model-access guidance is owned by successor 6.1.
- [x] 4.2 The two completed predecessor AX changes are archived without synchronizing their superseded deltas, and main specs receive this change's final AX-only requirements and scoped typed-contract exceptions. Validation confirms that no published backend-selection, legacy-history or drain requirement conflicts with the final contract.

Optional hint: `integrate-ax-coding-execution` and `refactor-to-ax-native-execution` are complete but unarchived; neither capability is in main specs yet. The supported archive CLI has `--skip-specs`. Preserve their historical artifacts and use the final deltas for publication. The current [reset guide](../../../docs/verification/actor-work-reset.md) still describes direct Substrate assignments.

## 5. Verify the finished architecture

- [x] 5.1 Focused configuration/storage/custody, current AX restart/history, admission-binding and doctor regressions pass, including unsupported-state and replaced-resource negatives. Required shared preparation, model/preview isolation, full/lightweight delivery, lost-reply continuity, exact-source checks/Review and retirement guarantees remain unchanged; their final native evidence is owned by successor 5.2–5.3.

Former 5.2's combined strict OpenSpec validation, `pnpm check` and `pnpm test:all` are owned by successor 6.3 and must pass on the final source before the combined work is handed off. Do not claim completion from historical checks or the old-platform development runs.

Optional hint: [testing guidance](../../../.agents/skills/testing/SKILL.md) calls for focused checks while editing and one final broad verification, with reruns only where later edits invalidate evidence. [Prior native parity](../../../docs/verification/evidence/ax-native/native-parity.json) and [repository checks](../../../docs/verification/evidence/ax-native/repository-checks.json) can establish a baseline where their recorded source matches the starting behavior; they do not prove newly changed setup or receipt bindings.

Plan review question: Could a simpler implementation satisfy every accepted scenario and still earn each checkbox? Keep upstream resource ownership and existing product gates; avoid a new general cluster manager or compatibility layer.

After this change is complete and the user requests archive:

- Archive this change using the normal OpenSpec workflow, preserving the already-published final spec contract.
