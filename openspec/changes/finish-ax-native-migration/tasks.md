# Tasks

## 1. Make the execution contract AX-only

- [x] 1.1 Authored configuration and supported saved configuration use one AX environment; removed direct/private-template formats are rejected without fallback, field stripping, migration or resource access.
- [x] 1.2 Provisioned writer, verifier and setup resources require complete AX custody and profile identity; pending preparation remains representable before allocation. Missing custody and mixed obsolete fields fail through bounded record diagnostics without rewriting stored bytes.
- [x] 1.3 Connections, assignments, provisioning, inventory, verification and reset operate on the required AX resource contract with no legacy environment union, template identity or prior-version drain path. Existing source, assignment, approval and uncertain-operation evidence retains its meaning.
- [x] 1.4 Ordinary fixtures describe valid AX resources, obsolete compatibility-only scenarios are removed, and focused tests distinguish unsupported records from current AX restart, history and custody behavior.

Optional hint: [storage contracts](../../../packages/runtime/src/storage/contracts.ts), [configuration contracts](../../../packages/runtime/src/config/contracts.ts) and [assignment identity](../../../packages/runtime/src/sandbox/assignments.ts) currently carry the old optional/union shapes. [Record scanning](../../../packages/runtime/src/storage/store.ts) already has bounded unavailable-record diagnostics; avoid building a replacement legacy reader.

## 2. Make persistent setup an explicit supported operation

- [x] 2.1 Runtime, setup, acceptance and generated-protocol provenance agree on the qualified versions and qualification format; incompatible inputs fail before enrollment or Task allocation without an upstream version upgrade.
- [ ] 2.2 Explicit administrator setup can install/reuse the pinned AX deployment and publish owned versioned definitions on a prepared isolated cluster. Matching resources retain identity; foreign ownership or conflicting definitions stop before replacement. Missing shared credential-provider policy or HTTPS trust is reported as an administrator prerequisite rather than patched implicitly.
- [ ] 2.3 Routine enrollment produces private persistent access material and usable repository configuration without copying publishing credentials or granting model Secret reads. Repetition and interruption reuse matching ownership or expose a concrete conflict, and configuration remains usable after process restart.

Optional hint: [ax_install.py](../../../scripts/sandbox/ax_install.py) currently assumes disposable exclusive ownership and applies fixed-name Secrets/policies plus shared provider/trust changes. Reuse its image/upstream installation knowledge, not those mutation assumptions. [AX access](../../../packages/runtime/src/sandbox/ax-access.ts) and [credentials](../../../packages/runtime/src/sandbox/credentials.ts) already own routine connection material.

## 3. Qualify actual persistent inputs and diagnose readiness

- [ ] 3.1 An operator can qualify the intended installed image, Workspace/profile, memory continuity, shared preparation, native authentication and workload-specific provider isolation through dedicated probes, without hand-authoring an admission receipt or rotating existing model keys.
- [x] 3.2 A successful receipt binds all relied-upon Workspace/profile, Gateway specifications/identities, enrolled principal and the finite named policy declarations specified by the AX access-policy scenarios. Routine scoped reads compare identities/content fingerprints; changed, recreated or unobservable inputs fail admission before Task creation. Secret-value rotation behind an unchanged approved reference remains supported. Command-only qualification records its actual Gateway selection, including explicit absence.
- [ ] 3.3 Failed or interrupted qualification grants no authority for unproven inputs, retains sanitized evidence and cleans only its owned temporary resources. A persistent setup test proves unrelated sentinel resources/credentials survive success, conflict and failure paths.
- [x] 3.4 Doctor reports bounded independent AX setup/access/identity/shared-resource/qualification results, distinguishes unavailable observations from verified readiness and exits unsuccessfully for blockers. Its positive and negative checks allocate no Tasks, admit no prompts, resume nothing and read no model secrets.

Optional hint: [current qualification admission](../../../packages/runtime/src/sandbox/ax.ts) binds Workspace/profile evidence but selects Gateway separately. A test that qualifies Workspace W then substitutes Gateway G2 must refuse before CreateTask. Existing [native qualification](../../../packages/runtime/tests/extended/ax-native-qualification.test.ts) and [operations](../../../packages/runtime/tests/extended/ax-operations.test.ts) exercise useful platform behavior; persistent qualification must not treat a disposable fixture receipt as authorization for different inputs.

## 4. Establish one current operational and specification story

- [x] 4.1 README, configuration/examples/schema, doctor guidance, setup/recovery/reset instructions and supported-API evidence describe AX operation, the fresh-state compatibility break and the retained preview/native transport. Obsolete experiment instructions are removed from current flows; comparison evidence remains clearly historical and links remain valid.
- [x] 4.2 The two completed predecessor AX changes are archived without synchronizing their superseded deltas, and main specs receive this change's final AX-only requirements and scoped typed-contract exceptions. Validation confirms that no published backend-selection, legacy-history or drain requirement conflicts with the final contract.

Optional hint: `integrate-ax-coding-execution` and `refactor-to-ax-native-execution` are complete but unarchived; neither capability is in main specs yet. The supported archive CLI has `--skip-specs`. Preserve their historical artifacts and use the final deltas for publication. The current [reset guide](../../../docs/verification/actor-work-reset.md) still describes direct Substrate assignments.

## 5. Verify the finished architecture

- [ ] 5.1 Focused configuration/storage/custody, setup/enrollment/qualification and doctor regressions pass, including the negative scenarios above. Native acceptance proves shared preparation, credential isolation/refresh, replacement and restore refusal, lost-reply pause/restart, exact-source checks and independent Review, full/lightweight delivery, iframe HTTP/streaming/WebSocket revocation, complete history and retirement. Retain source-bound evidence and empty owned Task/actor inventory; remove only disposable owned resources and never push fixture repositories to user remotes.
- [ ] 5.2 Strict OpenSpec validation, `pnpm check` and `pnpm test:all` pass on the final source. Report the actual removed compatibility responsibilities, remaining native dependencies, new operator entry points and material limits without making a line-count or performance claim unsupported by evidence.

Optional hint: [testing guidance](../../../.agents/skills/testing/SKILL.md) calls for focused checks while editing and one final broad verification, with reruns only where later edits invalidate evidence. [Prior native parity](../../../docs/verification/evidence/ax-native/native-parity.json) and [repository checks](../../../docs/verification/evidence/ax-native/repository-checks.json) can establish a baseline where their recorded source matches the starting behavior; they do not prove newly changed setup or receipt bindings.

Plan review question: Could a simpler implementation satisfy every accepted scenario and still earn each checkbox? Keep upstream resource ownership and existing product gates; avoid a new general cluster manager or compatibility layer.

After this change is complete and the user requests archive:

- Archive this change using the normal OpenSpec workflow, preserving the already-published final spec contract.
