import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import type { CodingEnvironment } from "../../src/config/contracts.ts";
import type { Substrate, ProvisionIdentity } from "../../src/sandbox/substrate.ts";

/** Administrative fault injection in the runner-owned cluster; never used by product recovery. */
export async function replaceNativeActor(
  infrastructure: Substrate,
  environment: typeof CodingEnvironment.Type,
  actor: Awaited<ReturnType<Substrate["provision"]>>,
  identity: ProvisionIdentity,
) {
  if (environment.mode !== "ax") {
    await infrastructure.retire(actor);
    const replacement = await infrastructure.provision(identity, {}, true);
    await infrastructure.resume(replacement);
    return replacement;
  }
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
  await ate("delete", "actor", actor.name, "-a", environment.atespace);
  await ate("create", "actor", actor.name, "-a", environment.atespace, "--template", actor.name);
  const replacement = JSON.parse(
    (await ate("get", "actor", actor.name, "-a", environment.atespace, "-o", "json")).stdout,
  );
  // Keep the Task and private template. This replaces only the native incarnation,
  // rather than reusing a deleted Task's cached Workspace profile in a new operation.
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
