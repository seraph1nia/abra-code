# Verify workspace Ideas on a phone

Use the [disposable native fixture](README.md) with a 390 × 844 viewport. Build the web app, then run the journey with an evidence directory outside the temporary installation.

```sh
pnpm exec agent-browser skills get core
pnpm web:build
ABRACODE_TEST_JOURNEY=local-ideas \
ABRACODE_TEST_EVIDENCE_DIR=/absolute/path/to/evidence \
pnpm test:one packages/runtime/tests/extended/native.test.ts
```

The Supervisor saves a private idea in a fresh workspace. The phone view searches for it, opens its local detail and attaches it to a question. The journey retries capture, accepts one excerpt through ordinary intake and checks the issue and its reverse link. Inspect the phone draft screenshot, chat snapshot, intake and native cleanup record.

Run `pnpm test:one packages/runtime/tests/integration/work-graph.test.ts` to verify current database reopen, request replay and rejection of unsupported formats.
