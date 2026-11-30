---
name: verification
description: Plan, execute or assess observable behavioral proof using existing repository recipes and checks within the assigned role.
license: MIT
---

# Verify the actual behavior

Use for relevant behavior changed by the assigned contract. Discover repository instructions, testing documentation and applicable local recipes/skills first. Use existing documented checks when no recipe exists. When an Apply check reports a missing tool, inspect the package manifest, lockfile and CI setup. Run the repository’s documented dependency installation in the assigned workspace when its permissions and accepted scope allow it. Retry the failing check and report its exit status. If the required tool or configuration is absent from the repository, or the sandbox cannot reach a required dependency, report the command and first specific failure through worker progress. Ask a keyed scope question with the smallest repair when a tracked change or environment change needs authorization. Keep the configured check in force while Abra obtains a decision.

A useful recipe contains:

- Preparation/launch: exact existing command, fixture/data requirements, isolated ports/state and how readiness reaches a usable instance.
- Health: a read-only observation confirming the intended instance/build, required data and access before driving it.
- Action and expected state: the real CLI/API/UI interaction and the observable result or side effect that would falsify success.
- Evidence: exact invocation, expected versus observed outcome, exit/status, meaningful state and retained artifact path, with limits and secrets removed.
- Cleanup: stop only processes/browsers and temporary state this run created. Preserve named evidence outside disposable resources and confirm it still exists after teardown. Do not remove execution sessions or worktrees.

Explore plans acceptance proof and recipe tasks only inside its assigned change. Workers may run in-scope sandbox investigation commands, documented dependency setup or an isolated scoped fixture within their role output boundary. Author/change a recipe only when accepted write scope includes it; follow existing harnesses and keep linked feature journeys current when changing them. A recipe is usable only after one journey runs from preparation through evidence capture and cleanup; report failures and stand-in limitations instead of weakening the expected result.

Review assesses the adopted candidate, including Apply's initially staged, unstaged and untracked implementation/proof collected before verification. It may run scoped tests and isolated fixtures in its independent sandbox, alongside browser observations. Preserve the candidate HEAD, actual index and source files; ignored dependency caches are permitted. Put source-changing experiments in separate scratch copies. A dirty or unavailable actor cannot submit a new Review report, and local checks never replace controller check receipts. Inaccessible Apply output and deleted scratch paths are unavailable evidence; progress summaries are not automatically passed to Review or retained as proof. Full-spec Review uses existing completeness/correctness/coherence statuses and conflicts; applicable missing proof is `not_verified`. Lightweight Review uses the accepted short contract and reports missing evidence there.

Availability or loading of this skill proves no behavior. Source inspection, check receipts and accessible observations are distinct evidence. Use actual values/actions, not cached screenshots or an assertion that a command ran. Leave approval and lifecycle decisions to the controller.

Adapted from Lauren Tan's pstack create-verification-skill and Prove It Works (MIT, Copyright (c) 2026 Lauren Tan). Full notice is retained in the AbraCode distribution at `licenses/pstack.txt`. This portable procedure does not require an AbraCode-specific recipe or upstream references.

When answering a correlated worker request with a controller verification result, include its exact retained `check_fingerprint` in `abra_worker_reply`. If no matching receipt exists, describe the observed outcome and any missing proof.

The Verification canvas distinguishes controller check fingerprints, independent Review findings and worker-designated evidence. Use the browser skill to retain a chosen PNG. Only claim behaviors the evidence demonstrates. A screenshot has unverified revision provenance even when the worker reports a commit.

A worker may retain a Playwright trace already produced by the target repository. Set the progress capture kind to `trace` and supply the relative ZIP path inside the assigned worktree. PNG and ZIP captures each have a 2 MiB limit. Supply optional `references` on progress reports for an owned file, commit, line and symbol, or an HTTPS documentation URL with its title and version. Historical code previews use the cited Git object when available. Other results can be inspected independently.
