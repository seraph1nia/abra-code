import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Effect } from "effect";
import { CrewError, type Execution } from "../domain.ts";

const exec = promisify(execFile);

/** Read a bounded regular blob from the issue's retained revision, including binary image assets. */
export function retainedFile(e: Execution, path: string, limit: number) {
  return Effect.tryPromise({
    try: async () => {
      const revision =
        e.delivered_commit ??
        e.sandbox_actor?.candidate?.head ??
        e.approved_plan_tree ??
        e.base_commit;
      const cwd = e.object_directory;
      if (
        !cwd ||
        !revision ||
        path.split("/").some((part) => !part || part === "." || part === "..")
      )
        throw Error("A retained revision and repository-relative file are required");
      const entry = await exec(
        "git",
        ["--literal-pathspecs", "ls-tree", "-z", revision, "--", path],
        { cwd, maxBuffer: 8192 },
      );
      const blob = /^100(?:644|755) blob ([0-9a-f]+)\t([^\0]+)\0$/.exec(entry.stdout);
      if (!blob || blob[2] !== path) throw Error("The revision does not contain this regular file");
      const { stdout } = await exec("git", ["cat-file", "blob", blob[1]], {
        cwd,
        encoding: "buffer",
        maxBuffer: limit,
        timeout: 10000,
      });
      return stdout;
    },
    catch: () =>
      new CrewError(
        "DOCUMENT_UNAVAILABLE",
        "The file is missing from the retained revision or exceeds the preview limit",
      ),
  });
}
