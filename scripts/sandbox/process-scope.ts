import { spawn } from "node:child_process";
import { once } from "node:events";

/** A private /proc contains the run's descendants, including reparented children.
 * Keep the caller's UID/GID and networking; AX's existing containers own workloads. */
export function processScopeCommand(program: string, args: readonly string[]) {
  if (process.platform !== "linux")
    throw Error("Native acceptance requires Linux process namespaces");
  return [
    "unshare",
    "--user",
    "--map-current-user",
    "--pid",
    "--fork",
    "--mount-proc",
    "--forward-signals",
    "--kill-child=SIGKILL",
    program,
    ...args,
  ];
}

export async function inProcessScope(program: string, args: readonly string[]): Promise<number> {
  const [command, ...argv] = processScopeCommand(program, args);
  const child = spawn(command, argv, { stdio: "inherit" });
  const interrupt = () => {
    child.kill("SIGINT");
  };
  const terminate = () => {
    child.kill("SIGTERM");
  };
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", terminate);
  try {
    const [code] = await once(child, "exit");
    return typeof code === "number" ? code : 1;
  } catch {
    throw Error(
      "Native acceptance process isolation is unavailable; no native resources were allocated",
    );
  } finally {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", terminate);
  }
}
