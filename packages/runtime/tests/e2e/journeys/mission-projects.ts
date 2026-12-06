import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parse, stringify } from "yaml";
import { AbsolutePath } from "@abracode/contracts/identities";
import { configuration } from "../../../src/config/protocol.ts";
import { portableRpc } from "../../helpers/portable-rpc.ts";
import type { NativeHarness } from "../native-harness.ts";

/** Team installations use their configured-repository path; their onboarding tool stays absent. */
export async function registerMissionProjects(
  h: NativeHarness,
  projects: readonly Record<string, unknown>[],
) {
  if (process.env.ABRACODE_MISSION_CELLS !== "1") {
    for (const project of projects)
      await h.invoke("abra_project_onboard", { ...project, action: "register" });
    return;
  }
  assert.ok(!h.tools.tools.some((tool) => tool.id === "abra_project_onboard"));
  const path = join(h.home, "abracode.yaml");
  const input = parse(await readFile(path, "utf8"));
  const declared = new Map(
    (input.repositories ?? []).map((p: Record<string, unknown>) => [p.id, p]),
  );
  for (const project of projects) declared.set(project.id, project);
  input.repositories = [...declared.values()];
  await writeFile(path, stringify(input), { mode: 0o600 });
  const report = await h.client
    .rpc(portableRpc(configuration))
    .reconcile(
      { session_id: h.supervisor.id, action: "apply", config_path: AbsolutePath.make(path) },
      h.loc,
    )
    .catch((error: { message?: string; type?: string; data?: { code?: string } }) => {
      throw Error(
        `Owned team configuration refused: ${error.data?.code ?? error.type ?? "UNKNOWN"}: ${error.message ?? "No message"}`,
      );
    });
  assert.ok(
    report.outcomes.every((outcome) =>
      ["registered/ready", "registered/setup-blocked"].includes(outcome.status),
    ),
    JSON.stringify(report.outcomes),
  );
}
