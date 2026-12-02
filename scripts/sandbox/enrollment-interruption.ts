/** Acceptance-only kubectl proxy: interrupt after one native creation, before its reply.
 * The private operation journal must let ordinary enrollment reconcile that same UID. */
import { execFileSync } from "node:child_process";
import { readFile, writeFile, access } from "node:fs/promises";
import { processCleanup, acceptanceMarker } from "./process-cleanup.ts";

const real = process.env.ABRA_ACCEPTANCE_REAL_KUBECTL;
const receipt = process.env.ABRA_ACCEPTANCE_ENROLLMENT_FAULT;
if (!real || !receipt || !process.env[acceptanceMarker])
  throw Error("Disposable enrollment fault context required");
const args = process.argv.slice(2),
  chunks: Buffer[] = [];
let absent = false;
try {
  await access(receipt);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  absent = true;
}
const create = args.indexOf("create");
const fault =
  absent &&
  create >= 0 &&
  args.includes("-f") &&
  args.includes("-") &&
  !args.some((arg) => arg.startsWith("--dry-run"));
// AX discovers its tunnel from kubectl's streaming readiness output. Preserve
// those descriptors exactly; buffering a forwarding command prevents readiness.
if (!fault) {
  if (!process.execve) throw Error("Native enrollment interruption requires Node execve");
  process.execve(real, [real, ...args], process.env);
}
for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
const input = Buffer.concat(chunks);
const native = fault ? await processCleanup() : undefined;
const parent = native?.open(process.ppid);
try {
  if (fault) {
    if (
      !parent ||
      parent.exited() ||
      !(await readFile(`/proc/${process.ppid}/environ`, "utf8"))
        .split("\0")
        .includes(`${acceptanceMarker}=${process.env[acceptanceMarker]}`)
    )
      throw Error("Could not pin owned enrollment process before fault injection");
  }
  const output = execFileSync(real, args, {
    input,
    stdio: ["pipe", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
  if (fault) {
    const body = JSON.parse(input.toString()),
      metadata = body.metadata;
    const current = JSON.parse(
      execFileSync(
        real,
        [
          ...args.slice(0, create),
          "get",
          body.kind,
          metadata.name,
          ...(metadata.namespace ? ["-n", metadata.namespace] : []),
          "-o",
          "json",
        ],
        { encoding: "utf8" },
      ),
    );
    if (!current.metadata.uid || !metadata.labels?.["abra.code/enrollment-operation"])
      throw Error("No operation-labelled creation to interrupt");
    await writeFile(
      receipt,
      JSON.stringify({
        kind: body.kind,
        name: metadata.name,
        namespace: metadata.namespace,
        uid: current.metadata.uid,
        operation: metadata.labels["abra.code/enrollment-operation"],
      }),
      { flag: "wx", mode: 0o600 },
    );
    parent!.signal(9);
  }
  process.stdout.write(output);
} catch {
  process.exitCode = 1;
} finally {
  parent?.close();
  native?.close();
}
