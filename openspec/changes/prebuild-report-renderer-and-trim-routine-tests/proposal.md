# Ship a prepared report renderer and shorten routine verification

## Outcome

An installed AbraCode exports an immutable report offline using the renderer built with the installation. Contributors get quicker feedback on UI and controller changes while real browser, native and compiler checks cover the places those systems can actually fail.

## Scope and choices

- Produce one portable renderer during the release build or explicit developer preparation. Identify the complete distributable by digest, including diagram host/engine, styles, format and notices. Export reads the installed assets and current-format receipts. Remove runtime source-tree and dependency freshness discovery. Per-document diagram preparation, atomic export and receipt validation still apply. [Current preparation](../../../packages/runtime/src/reporting/renderer-shell.ts) · [Offline handoff](../clarify-decision-evidence-and-report-handoffs/proposal.md)
- Keep Vitest, the four-worker cap and the existing routine/extended split. Move evidence permutations to readers and projections. Retain browser cases for actual focus, navigation, layout, cancellation and reconnection. Replace repeated source installs and compiler mutations with artifact tests plus a real build/export/open journey. The [team bootstrap matrix](../../../packages/runtime/tests/integration/team-controller.test.ts) disappears with [shared hosting](../retire-campaigns-and-shared-team-hosting/proposal.md). If this change lands earlier, test path variants directly and keep the real bootstrap rejection and supported isolation case.
- Use the reviewed run as a lead, then take a matched baseline on the implementation checkout. Approximate per-file times from that run were 93 s for web coherence, 61 s for team controller, 55 s for renderer shell and 49 s for inspector observation. They overlap. Attribute feature deletions separately from faster equivalent checks. [Suite policy](../../../docs/testing.md) · [Compiler case](../../../packages/runtime/tests/integration/renderer-shell.test.ts)

## Acceptance

Stage the built portable renderer bundle via the supported installation path into a fresh root that cannot access the build checkout, its cache or compiler. Export two saved documents there. Reopen relocated HTML offline with exact text, diagrams, disclosures and notices. A damaged bundle fails without changing saved JSON. Demonstrate lower matched end-to-end routine wall time including prerequisite builds. Record before/after routine wall time, per-file durations, browser/service startups and compiler invocations on the same host/settings, and identify where each distinct regression now runs.

## Capabilities

- [report-template](specs/report-template/spec.md) defines explicit preparation and digest identity.
- [continuous-integration](specs/continuous-integration/spec.md) defines routine and extended proof for these features.
