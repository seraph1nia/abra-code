import { parseArgs } from "node:util";
import { homedir, tmpdir } from "node:os";
import { join, resolve, relative, isAbsolute } from "node:path";
import { mkdir, mkdtemp, realpath } from "node:fs/promises";
import { Acceptance, acceptanceCases, executeAcceptance } from "./acceptance-run.ts";
import { processCleanup } from "./process-cleanup.ts";

// The public entrypoint creates the namespace before this process can allocate resources.
if (process.pid !== 1)
  throw Error("Use pnpm sandbox:acceptance to enter its private process namespace");
process.umask(0o077);
const { values } = parseArgs({
  options: {
    "gateway-state": { type: "string" },
    "gateway-kubeconfig": { type: "string" },
    ax: { type: "string", default: join(homedir(), ".ax/bin/ax") },
    evidence: { type: "string" },
    case: { type: "string", multiple: true },
    check: { type: "boolean", default: false },
  },
});
if (!values["gateway-state"] || !values["gateway-kubeconfig"])
  throw Error(
    "Usage: pnpm sandbox:acceptance --gateway-state PRIVATE_STATE --gateway-kubeconfig ADMIN_CONFIG [--check] [--case NAME] [--evidence NEW_DIRECTORY]",
  );
if (values.case?.some((name) => !acceptanceCases.some((entry) => entry[0] === name)))
  throw Error("Unknown native acceptance case");
const source = await realpath(values["gateway-state"]),
  config = await realpath(values["gateway-kubeconfig"]);
const evidence = values.evidence
  ? resolve(values.evidence)
  : await mkdtemp(join(tmpdir(), "abra-acceptance-evidence-"));
const within = relative(source, evidence);
if (!within || (!within.startsWith("..") && !isAbsolute(within)))
  throw Error("Evidence must be outside private gateway state");
if (values.evidence) await mkdir(evidence, { mode: 0o700 });
const native = await processCleanup(),
  abort = new AbortController();
const stop = () => abort.abort();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
const run = new Acceptance(
  evidence,
  await realpath(values.ax!),
  native,
  abort.signal,
  acceptanceCases.filter((entry) => !values.case?.length || values.case.includes(entry[0])),
);
try {
  await run.initialize();
  console.log("Evidence: " + evidence);
  const passed = await executeAcceptance(run, source, config, values.check);
  console.log("Native acceptance " + (passed ? "passed" : "failed") + "; evidence: " + evidence);
  process.exitCode = passed ? 0 : 1;
} finally {
  native.close();
  process.off("SIGINT", stop);
  process.off("SIGTERM", stop);
}
