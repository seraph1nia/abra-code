import { access as fileAccess } from "node:fs/promises";
import { join } from "node:path";
import type { CodingEnvironment } from "../config/contracts.ts";
import { Ax } from "./ax.ts";
import { SandboxAccess } from "./access.ts";
import { CrewError } from "../errors.ts";

export type AxDiagnostic = { check: string; ready: boolean; message: string };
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
) {
  const access = supplied ? undefined : new SandboxAccess();
  const tasks = access && new Ax(environment, access);
  const checks = supplied ?? {
    setup: async () => {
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
    qualification: (commands: boolean) => tasks!.qualification(commands),
  };
  const results: AxDiagnostic[] = [];
  try {
    for (const [name, run] of [
      ["persistent setup", checks.setup],
      ["authenticated installation access/identity", checks.access],
      ["enrollment/profile/access declarations", checks.inputs],
      ["Workspace/Gateway identity", checks.resources],
      ["writer qualification", () => checks.qualification(false)],
      ["command qualification", () => checks.qualification(true)],
    ] as const) {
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
