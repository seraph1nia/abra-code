import { parseArgs } from "node:util";
import { readFile, mkdir, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { Schema } from "effect";
import { AxEnvironment } from "../../src/config/contracts.ts";
import { MissionProfile } from "./mission-definition.ts";
import { implementationDigest } from "./corpus.ts";

if (process.env.ABRACODE_REAPED_PROCESS_SCOPE !== "1")
  throw Error("Use pnpm sandbox:mission-pilot for owned process isolation");
process.umask(0o077);
const { values } = parseArgs({
  options: {
    environment: { type: "string" },
    evidence: { type: "string" },
    profile: { type: "string", default: "standard" },
    baseline: { type: "boolean", default: false },
    cells: { type: "boolean", default: false },
  },
});
if (!values.environment || !values.evidence)
  throw Error(
    "Usage: pnpm sandbox:mission-pilot --environment QUALIFIED_CODING_EXECUTION.json --evidence NEW_DIRECTORY [--profile recovery|incompatible-sdk|preflight-drift|postflight-drift] [--baseline] [--cells]",
  );
const profile = Schema.decodeUnknownSync(MissionProfile)(values.profile);
if ((values.baseline || values.cells) && profile !== "standard")
  throw Error("Baseline and cells use the unchanged standard migration");
if (values.baseline && values.cells) throw Error("Select one baseline or campaign cell trial");
const environment = Schema.decodeUnknownSync(AxEnvironment)(
  JSON.parse(await readFile(resolve(values.environment), "utf8")),
);
const evidence = resolve(values.evidence);
await mkdir(evidence, { mode: 0o700 });
await writeFile(
  join(evidence, "run.json"),
  JSON.stringify(
    {
      kind: "owned-mission-pilot",
      profile,
      configuration: values.baseline ? "ordinary-issues" : "campaign",
      cells: values.cells,
      implementation_digest: await implementationDigest(),
      installation_uid: environment.installation_uid,
      ownership:
        "Test-owned controllers, local remotes and actors only; explicit prequalified AX installation remains owned by caller",
      real_model: "not_run",
      human_participants: 0,
    },
    null,
    2,
  ) + "\n",
  { flag: "wx", mode: 0o600 },
);
const root = await mkdtemp(join(tmpdir(), "abra-mission-run-"));
let code = 1;
try {
  const child = spawn(
    "pnpm",
    ["test:one", "packages/runtime/tests/extended/mission-campaign.test.ts", "--maxWorkers=1"],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        ABRA_CODING_ENVIRONMENT: JSON.stringify(environment),
        ABRACODE_TEST_EVIDENCE_DIR: evidence,
        ABRACODE_TEST_INSTALL_ROOT: root,
        ABRACODE_TEST_JOURNEY: "sandbox-missions",
        ABRACODE_MISSION_PROFILE: profile,
        ABRACODE_MISSION_CONFIGURATION: values.baseline ? "ordinary-issues" : "campaign",
        ABRACODE_MISSION_CELLS: values.cells ? "1" : "0",
      },
    },
  );
  code = await new Promise<number>((done, reject) => {
    child.once("exit", (c) => done(c ?? 1));
    child.once("error", reject);
  });
} finally {
  // The native test owns actor retirement. The private process namespace owns abandoned local descendants.
  // Preserve any failed fixture root for its retained custody/cleanup evidence instead of pretending it retired.
  if (code === 0) await rm(root, { recursive: true, force: true });
  await writeFile(
    join(evidence, "run-result.json"),
    JSON.stringify({ exit: code, temporary_installations: root, removed: code === 0 }) + "\n",
    { flag: "wx", mode: 0o600 },
  );
}
process.exitCode = code;
