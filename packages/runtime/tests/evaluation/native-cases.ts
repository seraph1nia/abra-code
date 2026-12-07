import { mkdir, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { TestContext } from "vite-plus/test";
import { nativeEnvironment } from "../helpers/native-environment.ts";
import { startNativeHarness } from "../e2e/native-harness.ts";
import { nativeDecisionCase, nativeLostPromptCase } from "../e2e/journeys/evaluation-decision.ts";
import { teamCells } from "../e2e/journeys/team-cells.ts";
import { repositoryDependency } from "../e2e/journeys/repository-dependency.ts";
import { sandboxJourney } from "../e2e/journeys/sandbox.ts";
import type { CaseId, Declaration } from "./corpus.ts";
import type { TrialContext } from "./context.ts";
import type { CaseObservation } from "./cases.ts";

export async function nativeCase(
  t: TestContext,
  id: CaseId,
  context: TrialContext,
  declaration: Declaration,
): Promise<CaseObservation> {
  const evidence = join(declaration.output, "native-" + id);
  if (nativeEnvironment().mode !== "ax") throw Error("Qualified AX environment required");
  await mkdir(evidence, { mode: 0o700 });
  await writeFile(join(evidence, "manifest.json"), JSON.stringify(declaration, null, 2) + "\n", {
    mode: 0o600,
    flag: "wx",
  });
  const journey =
    id === "E1"
      ? "sandbox-issue"
      : id === "E4"
        ? "sandbox-repair"
        : id === "E6"
          ? "team-cells"
          : "native-evaluation";
  const previous = process.env.ABRACODE_TEST_LOST_PROMPT;
  if (id === "E5") process.env.ABRACODE_TEST_LOST_PROMPT = "1";
  try {
    const lifetime = {
      task: t.task,
      onTestFinished: (close: () => void | Promise<void>) =>
        context.own("native fixture lifetime including partial startup", evidence, async () => {
          await close();
        }),
    } as TestContext;
    const h = await startNativeHarness(lifetime, { journey, evidenceDirectory: evidence });
    context.own("native controller and owned actors", h.root, () => h.close());
    let retained: string | undefined;
    switch (id) {
      case "E1":
      case "E4":
        await sandboxJourney(h);
        break;
      case "E2":
        await nativeDecisionCase(h);
        retained = "native-E2.json";
        break;
      case "E3":
        await repositoryDependency(h, declaration.limits);
        retained = "repository-dependency.json";
        break;
      case "E5":
        await nativeLostPromptCase(h);
        retained = "native-E5.json";
        break;
      case "E6":
        await teamCells(h);
        retained = "three-cells.json";
        break;
    }
    const observations: unknown = retained
      ? JSON.parse(await readFile(join(evidence, retained), "utf8"))
      : h.engineeringEvidence;
    return {
      disposition: "pass",
      observations: { evidence, native_assertions: observations, autonomous_quality: "not_run" },
    };
  } finally {
    if (previous === undefined) delete process.env.ABRACODE_TEST_LOST_PROMPT;
    else process.env.ABRACODE_TEST_LOST_PROMPT = previous;
  }
}
