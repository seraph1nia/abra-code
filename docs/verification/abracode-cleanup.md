# AbraCode cleanup verification

Measured on one Linux x86-64 host with Node 26.13.0, pnpm 12.21.0 and Vitest
5.1.0. The routine command was `pnpm test:all` with JSON and console reporters.
It includes the prerequisite workspace web build. Vitest used four file
workers, up to two concurrent browser tests, and `RAYON_NUM_THREADS=2`.
The original checkout was `9bb8720`. The renderer measurement used a frozen
copy of the campaign-retired implementation, with the prepared renderer and
test reorganization applied independently of the SQLite cutover.

| Stage                                             | Successful elapsed runs, seconds | Median, seconds | Passed tests | Skipped |
| ------------------------------------------------- | -------------------------------- | --------------: | -----------: | ------: |
| Baseline                                          | 141.061, 141.407, 140.102        |         141.061 |          886 |       3 |
| Campaigns and mission canvas retired              | 135.058, 134.815, 135.237        |         135.058 |          870 |       3 |
| Prepared renderer and equivalent routine coverage | 132.816, 126.336, 145.382        |         132.816 |          870 |       3 |

Campaign retirement saved 6.003 seconds at the median. On the retained feature
set, the renderer and test reorganization saved a further 2.242 seconds. One
additional run timed out during the real preview form submission at 128.730
seconds. It is recorded separately from successful elapsed runs.

A later verification run reproduced the form timeout. The browser test now
closes the peer preview tab after checking storage isolation and submits the
real form by keyboard. It still checks the POST, response and frame navigation.
The timings above come from the frozen measurement stages.

Process sampling every 100 ms observed 13 native service starts in every run.
Renderer and workspace Vite build processes fell from five to one. Distinct
Chromium test profiles fell from 74–75 at baseline to 72 after retirement,
then to 50–52 in the successful prepared-renderer runs. These are observed
process counts and can miss processes shorter than one sample.

| File                            | Campaign-retired run 1 | Prepared-renderer run 1 | Retained coverage                                                                                                                            |
| ------------------------------- | ---------------------: | ----------------------: | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `renderer-shell.test.ts`        |                48.18 s |                  0.11 s | Verification of complete, missing, interrupted and corrupted bundles. Fresh installation and offline browser behavior run separately.        |
| `team-controller.test.ts`       |                53.19 s |                 52.75 s | Direct configuration and path isolation checks with real bootstrap refusal and startup.                                                      |
| `inspector-observation.test.ts` |                34.67 s |                 29.39 s | Shared isolated browser. Cheap receipt classifications cover mismatches while the browser exercises actual decisions, Review and navigation. |
| `web-coherence.test.ts`         |                80.54 s |                 84.78 s | The real browser still exercises preview origins and form submission, focus, layout, reconnect and workspace behavior.                       |

The Dex acceptance opens separate Alice and Bob sessions in Payments. Bob
finds Alice's task and continues its conversation, and Carol in Search is
denied through both search and a copied direct link. It checks logout
revocation, surviving teammate access and authorized previews. The three
disposable cell journey exercised ordinary issues and restarted one cell while
two peers remained usable.

The report installation test stages the verified distribution, removes its
source checkout and compiler, exports two saved reports and opens both from a
relocated offline location. Corrupting the installed bundle refuses a new
export while retaining prior HTML and canonical report JSON.

The SQLite process test kills independent writers on either side of claim,
block, resume and closure. Each reader observes a complete former or new
checkpoint, status and history. The contention test rejects a stale write
after a competing revision wins. A real AX journey lost the first push receipt,
restarted Abra, verified the exact local remote branch and closed the API issue.
The dependent consumer then passed its own Review and delivered. Two pushes
were recorded for the two repositories. The lead and worker follow-up tests exercise
the controller commands for missing replies, repeated observation, restart,
authority, duplicate follow-up and a late answer.

Raw evidence, including per-file timings, process observations and native
reports from the disposable runs, was retained under
`/tmp/abracode-cleanup.Q3S8cDaL`.

Final `pnpm check` passed. Final `pnpm test:all` passed 201 files with
878 passing tests and three skips. Strict OpenSpec validation passed for all
78 archived changes. The final bulk check reported 21 warning-bearing items
and zero errors. The last archive introduced no new warning.

The central and AX native log probes returned watermarks without the ordered
event bodies. The existing observer remains the source of admission and
completion evidence. The standard managed AX Research worker completed its
retained report without a delegation tool.

The [managed qualification](../../packages/runtime/tests/extended/managed-research-delegation.test.ts)
ran on OpenCode 2.3.0 with a digest-pinned disposable actor overlay and a
fixture-only model gateway. The parent could delegate one exact question and
submit its own report. The child could read only the tracked `reference.txt`.
The native job identified the parent and exact child. The child's private
finding arrived in the parent session, and Abra accepted a report that
attributed the finding to the native reader. No independent Review or delivery
receipt was issued.

The second run held the child open while the parent was idle. Parent
interruption left the job running. Interrupting the child closed the provider
request and left zero running descendants before the controller released the
actor. Production delegation was declined pending explicit descendant
ownership and a separate permission change.

The managed test, identity ledger and provider cancellation counter are in
`managed-v3-result` under `/tmp/abra-research-qualification.ykdsVeMS`. The
standalone and AX fixtures used disposable workspaces and local remotes.
