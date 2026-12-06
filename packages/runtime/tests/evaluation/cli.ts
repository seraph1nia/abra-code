import { readFile, access } from "node:fs/promises";
import { AxEnvironment } from "../../src/config/contracts.ts";
import { execFileSync, spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Schema } from "effect";
import {
  CaseId,
  EvidenceMode,
  TrialConfiguration,
  declareEvaluation,
  implementationDigest,
} from "./corpus.ts";
import { runEvaluation, reconcileInterruptedEvaluation } from "./runner.ts";
import { MissionProfile } from "./mission-definition.ts";

const { values } = parseArgs({
  options: {
    "dry-run": { type: "boolean", default: false },
    run: { type: "boolean", default: false },
    output: { type: "string" },
    seed: { type: "string", default: "42" },
    case: { type: "string", multiple: true },
    mode: { type: "string", default: "fixture" },
    configuration: { type: "string", default: "ordinary-issues" },
    profile: { type: "string", default: "standard" },
    "native-environment": { type: "string" },
  },
});
if (values["dry-run"] === values.run) throw Error("Select exactly one of --dry-run or --run");
const revision = execFileSync("git", ["rev-parse", "HEAD"], {
  cwd: fileURLToPath(new URL("../../../../", import.meta.url)),
  encoding: "utf8",
}).trim();
const declaration = declareEvaluation({
  revision,
  implementation_digest: await implementationDigest(),
  seed: Number(values.seed),
  mode: Schema.decodeUnknownSync(EvidenceMode)(values.mode),
  configuration: Schema.decodeUnknownSync(TrialConfiguration)(values.configuration),
  profile: Schema.decodeUnknownSync(MissionProfile)(values.profile),
  ...(values.case && {
    cases: values.case.map((value) => Schema.decodeUnknownSync(CaseId)(value)),
  }),
  ...(values.output && { output: values.output }),
});
if (values["dry-run"]) process.stdout.write(JSON.stringify(declaration, null, 2) + "\n");
else if (declaration.mode === "native" && values["native-environment"]) {
  if (process.env.ABRACODE_REAPED_PROCESS_SCOPE !== "1") {
    try {
      await access(declaration.output);
      throw Error("Evaluation output already exists");
    } catch (error) {
      if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT"))
        throw error;
    }
    const child = spawn(
      process.execPath,
      [
        "--import",
        "tsx",
        fileURLToPath(new URL("../../../../scripts/sandbox/mission-corpus.ts", import.meta.url)),
        ...process.argv.slice(2),
      ],
      {
        stdio: "inherit",
      },
    );
    const interrupt = () => {
      child.kill("SIGINT");
    };
    const terminate = () => {
      child.kill("SIGTERM");
    };
    process.on("SIGINT", interrupt);
    process.on("SIGTERM", terminate);
    try {
      process.exitCode = await new Promise<number>((done, reject) => {
        child.once("exit", (code) => done(code ?? 1));
        child.once("error", reject);
      });
    } finally {
      process.off("SIGINT", interrupt);
      process.off("SIGTERM", terminate);
    }
    if (process.exitCode !== 0) {
      try {
        await access(join(declaration.output, "manifest.json"));
      } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT")
          throw Error(
            "Native runner failed before its manifest was retained; no trial was admitted",
          );
        throw error;
      }
      await reconcileInterruptedEvaluation(declaration);
    }
  } else {
    const environment = Schema.decodeUnknownSync(AxEnvironment)(
      JSON.parse(await readFile(values["native-environment"], "utf8")),
    );
    const child = spawn(
      "pnpm",
      ["test:one", "packages/runtime/tests/extended/mission-corpus.test.ts", "--maxWorkers=1"],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          ABRA_CODING_ENVIRONMENT: JSON.stringify(environment),
          ABRACODE_EVALUATION_DECLARATION: JSON.stringify(declaration),
        },
      },
    );
    process.exitCode = await new Promise<number>((done, reject) => {
      child.once("exit", (code) => done(code ?? 1));
      child.once("error", reject);
    });
  }
} else {
  const abort = new AbortController();
  const stop = () => abort.abort();
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  try {
    const result = await runEvaluation(declaration, { signal: abort.signal });
    process.stdout.write(JSON.stringify({ output: declaration.output, ...result }, null, 2) + "\n");
    process.exitCode = result.acceptance === "pass" ? 0 : 1;
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}
