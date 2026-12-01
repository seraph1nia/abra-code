import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Schema } from "effect";
import { CodingEnvironment } from "../config/contracts.ts";
import { AxProbeOptions, qualifyAx } from "../sandbox/ax-qualification.ts";

export async function runAxQualification() {
  const [environmentPath, probesPath, evidencePath] = process.argv.slice(2);
  if (!environmentPath || !probesPath || !evidencePath)
    throw Error("Usage: pnpm ax:qualify CODING_EXECUTION.json PROBES.json EVIDENCE_DIRECTORY");
  const signal = new AbortController();
  const stop = () => signal.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    const e = Schema.decodeUnknownSync(CodingEnvironment, {
      onExcessProperty: "error",
      reportInput: false,
    })(JSON.parse(await readFile(environmentPath, "utf8")));
    const probes = Schema.decodeUnknownSync(AxProbeOptions, {
      onExcessProperty: "error",
      reportInput: false,
    })(JSON.parse(await readFile(probesPath, "utf8")));
    const q = await qualifyAx(e, probes, resolve(evidencePath), signal.signal);
    console.log(JSON.stringify({ qualified_workspace: q.workspace.uid, workloads: q.workloads }));
  } finally {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
  }
}
