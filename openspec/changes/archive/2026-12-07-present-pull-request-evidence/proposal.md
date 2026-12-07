# Show reviewers what AbraCode verified

## Outcome

A reviewer opening an AbraCode PR can see the requested outcome, what verification established, and what independent Review found before expanding any details. For a visible change, one captioned screenshot can show the result.

## Scope and choices

- **Ship the text improvement first.** Lead with the outcome, check result and Review finding. Put full commands and supporting detail under “Check details.” On a draft, distinguish completed candidate checks from outstanding delivery steps. The controller writes the Markdown structure and renders supplied text literally, including text containing headings, image syntax, HTML, fences or summary markers. Use the existing [PR body builder](../../../packages/runtime/src/git/pr-content.ts).
- **Add one optional PNG in a second increment.** Independent Review may designate an existing screenshot for publication to the issue's target repository, with a caption describing the visible behavior. The controller resolves the exact receipt and verifies its bytes. Selection belongs to the reviewed candidate. The caption identifies worker-reported revision provenance where applicable. Existing reviews without a selection publish text alone. [Retained evidence](../../../packages/runtime/src/workflow/worker-evidence.ts) · [Review receipt](../../../packages/runtime/src/storage/contracts.ts)
- **Use the existing publisher and GitHub rendering.** Attach the PNG to the owned, open PR with the installed GitHub CLI. Keep its hosted reference inside the controller's summary. Screenshot publication is supplemental to delivery. Both increments use existing dependencies, skills and renderer versions. [Publisher](../../../packages/runtime/src/git/publish.ts) · [GitHub CLI attachment semantics](https://cli.github.com/manual/gh_pr_edit)

## Acceptance

- A text-only PR makes the outcome and available results readable at a glance. Commands remain accessible. Supplied Markdown cannot introduce a second status, attachment or summary boundary. Refreshing the summary preserves human-authored text outside it.
- A UI PR shows exactly the selected image with its caption. A corrected candidate retires the previous selection. Only the selected PNG is uploaded. GitHub CLI rewrites matching image references throughout the submitted body, so the temporary filename must occur only in the intended controller-owned reference. A human-authored link with a colliding filename survives byte-for-byte.
- After a lost reply or a nonzero upload exit, the controller re-reads the exact PR before retrying. An already published image survives refresh and appears once. An unavailable attachment leaves a usable text PR and a visible diagnostic in AbraCode. Extend the [disposable forge fixture](../../../packages/runtime/tests/e2e/forge.mjs) to exercise URL rewriting and a successful edit followed by a reported failure.

## Capabilities

Modify [`delivery-evidence`](../../specs/delivery-evidence/spec.md), specifically “PR content describes intent and evidence,” to cover summary presentation and optional screenshot publication.
