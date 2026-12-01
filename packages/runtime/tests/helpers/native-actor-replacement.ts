import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import type { CodingEnvironment } from "../../src/config/contracts.ts";
import type { Ax } from "../../src/sandbox/ax.ts";
import type { ProvisionIdentity } from "../../src/sandbox/task.ts";

/** Administrative fault injection in the runner-owned cluster; never used by product recovery. */
export async function replaceNativeActor(
  infrastructure: Ax,
  environment: typeof CodingEnvironment.Type,
  actor: Awaited<ReturnType<Ax["provision"]>>,
  _identity: ProvisionIdentity,
) {
  if (!process.env.ABRACODE_ACCEPTANCE_RUN) throw Error("Disposable acceptance required");
  const invoke = promisify(execFile);
  const args = [
    "--kubeconfig",
    join(environment.state_directory, "admin/kubeconfig"),
    "--endpoint",
    "127.0.0.1:" + (environment.api_port ?? 18443),
  ];
  const ate = (...command: string[]) =>
    invoke(join(environment.state_directory, "bin/kubectl-ate"), [...args, ...command]);
  const observed = await infrastructure.get(actor.name);
  const profile = observed.spec.profile as { ateTemplate?: { name?: string } } | undefined;
  const workspace = (await infrastructure.access
    .axApi(environment)
    .call("GetWorkspace", { atespace: environment.atespace, name: environment.workspace })) as any;
  const template = profile?.ateTemplate?.name ?? workspace.spec.profile.ateTemplate.name;
  await ate("delete", "actor", actor.name, "-a", environment.atespace);
  await ate("create", "actor", actor.name, "-a", environment.atespace, "--template", template);
  const replacement = JSON.parse(
    (await ate("get", "actor", actor.name, "-a", environment.atespace, "-o", "json")).stdout,
  );
  // Keep the AX Task and shared Workspace profile; replace only the native incarnation.
  await invoke(join(environment.state_directory, "bin/ax"), [
    "--server",
    "127.0.0.1:" + environment.ax_port,
    "-a",
    environment.atespace,
    "resume",
    "task",
    actor.name,
  ]);
  return { ...actor, uid: replacement.metadata.uid as string };
}
