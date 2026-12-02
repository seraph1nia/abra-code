import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { Schema } from "effect";
import { Effect } from "effect";
import { dirname, basename } from "node:path";
import { AbsolutePath, LockKey } from "@abracode/contracts/identities";
import { FileLocks } from "../storage/lock.ts";
import { CrewError } from "../errors.ts";
import { CodingEnvironment } from "../config/contracts.ts";
import { AxProbeOptions, qualifyAx } from "../operator/ax/ax-qualification.ts";
import { Enrollment } from "../operator/ax/enrollment.ts";
export { runAxGateway, checkAxGateway } from "./ax-gateway.ts";

export { axRelease } from "../sandbox/ax-contract.ts";
export {
  atomicPrivate,
  privateJson,
  privateCommand,
  readPrivateJson,
} from "../sandbox/credential-material.ts";
export {
  parseAxEnrollmentPlan,
  enrollmentDefinitions,
  enrollmentDeclarations,
  type AxEnrollmentPlan,
} from "../operator/ax/ax-enrollment-contract.ts";
export { AxEnrollment, validateAxPublicInputs } from "../sandbox/ax-inputs.ts";
export { sha256Json } from "../digest.ts";

export function withAxOperatorLock<A>(path: string, operation: () => Promise<A>, waitSeconds = 30) {
  return Effect.runPromise(
    new FileLocks(AbsolutePath.make(dirname(path))).with(
      LockKey.make(basename(path)),
      () => Effect.tryPromise({ try: operation, catch: CrewError.from }),
      { waitSeconds },
    ),
  );
}

export async function runAxEnrollment() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { state: { type: "string" } },
  });
  if (positionals.length !== 1 || !values.state)
    throw Error("Usage: pnpm ax:enroll PLAN.json --state PRIVATE_STATE");
  let owner: Enrollment | undefined;
  try {
    owner = new Enrollment(JSON.parse(await readFile(positionals[0], "utf8")));
    console.log(JSON.stringify(await owner.enroll(values.state), null, 2));
  } catch (error) {
    console.error(
      error instanceof CrewError && error.code === "AX_ENROLLMENT_UNSUPPORTED"
        ? error.message
        : "AX enrollment refused during " +
            (owner?.stage ?? "public input validation") +
            "; preserve the installation/private operation and inspect its identity, inputs and native access before retrying.",
    );
    process.exitCode = 1;
  } finally {
    await owner?.close();
  }
}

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
