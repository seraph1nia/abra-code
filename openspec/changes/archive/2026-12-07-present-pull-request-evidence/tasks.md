# Tasks

- [x] 1.1 Lead the PR summary with the requested outcome, target-specific checks and independent Review. Keep command detail accessible, escape supplied text, and preserve human-authored bytes on refresh.
- [x] 2.1 Let independent Review select one exact retained screenshot with a caption for the target repository and reviewed head. Verify the receipt and bytes and preserve compatibility with older reviews.
- [x] 2.2 Publish the PNG only to the exact owned open PR. Preserve a matching hosted reference on refresh, handle conflicting filenames and uncertain command outcomes, and expose supplemental failure without blocking text delivery.
- [x] 3.1 Exercise text-only and screenshot publication against the disposable forge, including a reported failure after a successful edit, and run final repository verification.

The disposable forge published to a temporary bare Git remote. It recorded one matching PNG after an edit reported failure, preserved a colliding human-authored image link byte for byte, and performed zero further uploads on replay. A different head retired the reference. Corrupted retained bytes produced a visible warning alongside the text PR. The Review test exercised a wrong repository, a mismatched hash and a replay of the accepted selection. [Publication regression](../../../packages/runtime/tests/integration/pull-request-evidence.test.ts) · [Review regression](../../../packages/runtime/tests/unit/candidate-finishing.test.ts)
