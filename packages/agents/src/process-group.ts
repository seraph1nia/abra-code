import { readFile, readdir } from "node:fs/promises";

/** Linux kill(0) includes unreaped zombies. Confirm no live member/thread remains. */
export async function groupStopped(pid: number) {
  try {
    process.kill(-pid, 0);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ESRCH") return true;
    throw error;
  }
  if (process.platform !== "linux") return false;
  const stat = async (path: string) => {
    try {
      const value = await readFile(path, "utf8");
      const fields = value.slice(value.lastIndexOf(")") + 2).split(" ");
      if (!fields[0] || !Number.isSafeInteger(Number(fields[2])))
        throw Error("Unconfirmed process state");
      return { group: Number(fields[2]), stopped: fields[0] === "Z" || fields[0] === "X" };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
  };
  for (const member of (await readdir("/proc")).filter((name) => /^\d+$/.test(name))) {
    const state = await stat(`/proc/${member}/stat`);
    if (!state || state.group !== pid) continue;
    if (!state.stopped) return false;
    // A thread-group leader can exit before its other threads.
    let threads: string[];
    try {
      threads = await readdir(`/proc/${member}/task`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
    for (const thread of threads) {
      const state = await stat(`/proc/${member}/task/${thread}/stat`);
      if (state && !state.stopped) return false;
    }
  }
  return true;
}
