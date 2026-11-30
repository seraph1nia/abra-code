import { relative } from "node:path";
import { git } from "@abracode/agents/git-transfer";
import {
  workerBrowserDirectory,
  type WorkerAssignment,
} from "@abracode/contracts/workflow/worker-report";
import { CrewError } from "../domain.ts";

/** Check imported Git content too: a retained actor image may predate the guard. */
export async function assertLegacyBrowserContent(
  root: string,
  before: string,
  after: string,
  assignments: readonly Pick<WorkerAssignment, "session_id" | "browser_layout">[],
) {
  const paths = assignments
    .filter((a) => !a.browser_layout)
    .map((a) => relative(root, workerBrowserDirectory(a, root)));
  if (!paths.length) return;
  if (await git(root, "--literal-pathspecs", "diff", "--name-only", before, after, "--", ...paths))
    throw new CrewError(
      "BROWSER_LEGACY_CONTENT",
      "Legacy browser evidence dirties the checkout. Preserve the assigned screenshots outside repository source and explicitly retry; existing files were retained.",
    );
}
