import { lstat, readlink, realpath } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { Patch } from "@opencode/util/patch";
import { Result } from "effect";
import {
  workerAssignmentRole,
  type WorkerAssignment,
} from "@abracode/contracts/workflow/worker-report";
import { protectedControlPath } from "./policy.ts";
import { toToolError } from "./tool-boundary.ts";

const invalidPath = () =>
  toToolError(
    "PATH_SCOPE",
    "Native edit is outside the assigned writable scope or reaches protected control content.",
    "Use paths inside the assigned writable scope; preserve conflicting files and report an unresolved scope question.",
  );

/** Resolve every link target, including linked parents of new files. Shell remains trusted actor execution. */
export async function assertWorkerWrite(
  directory: string,
  assignment: WorkerAssignment,
  resource: string,
) {
  const role = workerAssignmentRole(assignment);
  if (role !== "apply" && role !== "explore")
    throw toToolError(
      "ROLE_TOOL",
      "This role cannot use native repository editing tools.",
      "Use sandbox investigation commands and submit findings through the assigned worker reporting tools.",
    );
  const root = resolve(directory);
  if (
    (await realpath(root).catch(() => undefined)) !== root ||
    (role === "explore" && !assignment.change)
  )
    throw invalidPath();
  const allowed = role === "explore" ? join(root, "openspec/changes", assignment.change!) : root;
  const check = (path: string) => {
    if (
      (path !== allowed && !path.startsWith(allowed + sep)) ||
      protectedControlPath(path, root, role)
    )
      throw invalidPath();
  };
  const links = new Set<string>();
  const follow = async (path: string): Promise<void> => {
    check(path);
    let current = root;
    const segments = relative(root, path).split(sep);
    for (let index = 0; index < segments.length; index++) {
      current = join(current, segments[index]);
      let stat;
      try {
        stat = await lstat(current);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        throw invalidPath();
      }
      if (!stat.isSymbolicLink()) continue;
      if (links.has(current) || links.size >= 40) throw invalidPath();
      links.add(current);
      const link = await readlink(current).catch(() => {
        throw invalidPath();
      });
      const target = resolve(dirname(current), link);
      check(target);
      return follow(resolve(target, ...segments.slice(index + 1)));
    }
  };
  const path = resolve(root, resource);
  if (path === allowed) throw invalidPath();
  await follow(path);
}

/** Preflight every patch hunk and move destination before any native mutation. */
export function nativeWritePaths(tool: string, input: unknown): string[] {
  if (!["edit", "write", "patch"].includes(tool)) return [];
  const invalid = () =>
    toToolError(
      "WRITE_INPUT",
      "Native edit input does not identify valid affected paths.",
      "Correct the native path or patchText input before retrying.",
    );
  if (!input || typeof input !== "object") throw invalid();
  if (tool !== "patch") {
    if (!("path" in input) || typeof input.path !== "string") throw invalid();
    return [input.path];
  }
  if (!("patchText" in input) || typeof input.patchText !== "string") throw invalid();
  const parsed = Patch.parse(input.patchText);
  if (Result.isFailure(parsed)) throw invalid();
  return parsed.success.flatMap((hunk) =>
    hunk.type === "update" && hunk.movePath ? [hunk.path, hunk.movePath] : [hunk.path],
  );
}
