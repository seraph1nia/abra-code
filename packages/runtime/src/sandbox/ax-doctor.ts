import { access as fileAccess, readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import type { CodingEnvironment } from "../config/contracts.ts";
import { Ax } from "./ax.ts";
import { SandboxAccess } from "./access.ts";
import { CrewError } from "../errors.ts";

import { observeLocal } from "./ax-local.ts";

export type AxDiagnostic = { check: string; ready: boolean; code?: string; message: string };
/** Each result is bounded and independent. These checks never allocate or resume Tasks. */
export async function diagnoseAx(
  environment: typeof CodingEnvironment.Type,
  supplied?: {
    setup: () => Promise<unknown>;
    access: () => Promise<unknown>;
    inputs: () => Promise<unknown>;
    resources: () => Promise<unknown>;
    qualification: (commands: boolean) => Promise<unknown>;
  },
  workflow?: "full-openspec" | "lightweight-fix" | "research-only",
) {
  const access = supplied
    ? undefined
    : new SandboxAccess(undefined, workflow ? "observe" : "maintain");
  const tasks = access && new Ax(environment, access);
  const checks = supplied ?? {
    setup: async () => {
      await observeLocal(environment);
      for (const path of [
        "client/kubeconfig",
        "client/ax-enrollment.json",
        "client/client.pem",
        "client/ca.pem",
        "bin/kubectl-ate",
      ])
        await fileAccess(join(environment.state_directory, path));
    },
    access: () => access!.axReady(environment),
    inputs: () => access!.qualificationInputs(environment),
    resources: () => tasks!.inspectResources(),
    qualification: (commands: boolean) => tasks!.qualification(commands ? "commands" : "writer"),
  };
  const results: AxDiagnostic[] = [];
  const nativeChecks: Array<readonly [string, () => Promise<unknown>]> = supplied
    ? []
    : [
        [
          "native worker capacity",
          async () => {
            const workers = await tasks!.listWorkerPods();
            if (!workers.some((worker) => worker.status === "ready"))
              throw new CrewError(
                "AX_CAPACITY_WAIT",
                "The native ax-workers pool has no ready worker. Inspect native capacity explicitly; doctor does not scale or repair it.",
              );
          },
        ],
        [
          "configured model service",
          async () => {
            const enrollment = JSON.parse(
              await readFile(
                join(environment.state_directory, "client/ax-enrollment.json"),
                "utf8",
              ),
            );
            const model = enrollment.declarations.find(
              (d: { key: string }) => d.key === "model-image",
            );
            if (!model) return;
            const { stdout } = await promisify(execFile)(
              "kubectl",
              [
                "--kubeconfig",
                join(environment.state_directory, "client/kubeconfig"),
                "--request-timeout=5s",
                "-n",
                model.namespace,
                "get",
                "deployment",
                model.name,
                "-o",
                "json",
              ],
              { timeout: 6000, maxBuffer: 1024 * 1024 },
            );
            const value = JSON.parse(stdout);
            if (value.spec.replicas !== 1 || !(value.status?.availableReplicas > 0))
              throw new CrewError(
                "AX_MODEL_UNAVAILABLE",
                "The configured subscription service is quiesced or unavailable. Inspect its route and operator authentication state; explicit reauthentication may be required. Doctor reads no login state and makes no provider request.",
              );
          },
        ],
      ];
  try {
    for (const [name, run] of [
      ["persistent setup", checks.setup],
      ["authenticated installation access/identity", checks.access],
      ["enrollment/profile/access declarations", checks.inputs],
      ["Workspace/Gateway identity", checks.resources],
      ["writer qualification", () => checks.qualification(false)],
      ["command qualification", () => checks.qualification(true)],
      ...nativeChecks,
    ] as const) {
      if (workflow === "research-only" && name === "command qualification") continue;
      try {
        await run();
        results.push({
          check: name,
          ready: true,
          message: "Observed; provider-request success is untested by doctor",
        });
      } catch (error) {
        results.push({
          check: name,
          ready: false,
          code: error instanceof CrewError ? error.code : undefined,
          message:
            error instanceof CrewError
              ? error.code + ": " + error.message
              : "Observation unavailable. Check persistent AX setup and scoped access; run ax:qualify after inputs are ready.",
        });
      }
    }
  } finally {
    access?.close();
  }
  return results;
}
