import type { Plugin } from "@opencode/plugin";

type Storage = Plugin.Context["storage"];
const writes = new WeakMap<Storage, Promise<unknown>>();
/** Both RPC owners share the actor. A concurrent first bind may claim only one mode. */
export function claimWorkerMode<A>(
  storage: Storage,
  mode: "issue" | "campaign-check",
  bind: () => Promise<A>,
) {
  const next = (writes.get(storage) ?? Promise.resolve()).then(async () => {
    const previous = await storage.get("worker-mode");
    if (previous !== undefined && previous !== mode)
      throw Error("Actor belongs to another execution owner");
    if (mode === "campaign-check" && (await storage.get("assignment")) !== undefined)
      throw Error("Actor belongs to an issue assignment");
    if (previous === undefined) await storage.set("worker-mode", mode);
    return bind();
  });
  writes.set(
    storage,
    next.catch(() => {}),
  );
  return next;
}
