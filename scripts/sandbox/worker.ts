import { axRelease, privateCommand } from "@abracode/runtime/ax-operator";

const registryImage =
  "registry:2@sha256:a3d8aaa63ed8681a604f1dea0aa03f100d5895b6a58ace528858a7b332415373";
export type WorkerCommand = (name: string, argv: string[]) => Promise<string>;
const invoke = async (argv: string[]) => (await privateCommand(argv)).toString().trim();

/** Use AX's documented local registry; never replace an existing conflicting resource. */
export async function prepareWorkerRegistry(command = invoke) {
  const listed = await command([
    "docker",
    "ps",
    "-a",
    "--filter",
    "name=^/kind-registry$",
    "--format",
    "{{.ID}}",
  ]);
  if (listed) {
    const [value] = JSON.parse(await command(["docker", "inspect", "kind-registry"]));
    if (
      ![registryImage, "registry:2"].includes(value.Config.Image) ||
      JSON.stringify(value.HostConfig.PortBindings) !==
        JSON.stringify({ "5000/tcp": [{ HostIp: "127.0.0.1", HostPort: "5001" }] }) ||
      value.State.Status !== "running"
    )
      throw Error("Existing kind-registry conflicts or is stopped; inspect it without replacement");
    const [image] = JSON.parse(await command(["docker", "image", "inspect", value.Image]));
    if (!image.RepoDigests?.some((digest: string) => digest.endsWith(registryImage.split("@")[1])))
      throw Error("Existing registry image digest conflicts with the qualified registry");
  }
  // Inspect the network before any write, even when the registry is missing.
  const [network] = JSON.parse(await command(["docker", "network", "inspect", "kind"]));
  if (!listed)
    await command([
      "docker",
      "run",
      "-d",
      "--restart=unless-stopped",
      "--label",
      "io.abracode.owner=ax-local",
      "-p",
      "127.0.0.1:5001:5000",
      "--name",
      "kind-registry",
      registryImage,
    ]);
  if (
    !Object.values(network.Containers ?? {}).some(
      (container) => (container as { Name: string }).Name === "kind-registry",
    )
  )
    await command(["docker", "network", "connect", "kind", "kind-registry"]);
}

export async function publishWorker(run: WorkerCommand, tag: string) {
  if (!/^localhost:5001\/abra-worker:[a-z0-9][a-z0-9.-]{0,80}$/.test(tag))
    throw Error("Use a task-owned localhost:5001/abra-worker tag");
  const base = tag + "-base";
  await run("worker-build", [
    "docker",
    "build",
    "-f",
    "scripts/sandbox/worker/Dockerfile",
    "-t",
    base,
    ".",
  ]);
  await run("worker-runner", [
    "docker",
    "build",
    "-f",
    "scripts/sandbox/ax/worker.Dockerfile",
    "--build-arg",
    "AX_RUNNER_IMAGE=" + axRelease.runner_image,
    "--build-arg",
    "ABRA_WORKER_IMAGE=" + base,
    "-t",
    tag,
    ".",
  ]);
  const pushed = await run("worker-push", ["docker", "push", tag]);
  const digest = pushed.match(/digest: (sha256:[a-f0-9]{64})/)?.[1];
  if (!digest) throw Error("Registry did not confirm an immutable worker digest");
  return "localhost:5001/abra-worker@" + digest;
}
