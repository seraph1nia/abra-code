import { assertLegacyBrowserContent } from "./browser-evidence.ts";
import type { WorkerAssignment } from "@abracode/contracts/workflow/worker-report";
import { join } from "node:path";
import { writeFile } from "node:fs/promises";
import type { ChangeName } from "@abracode/contracts/identities";
import type { PlanPatch } from "@abracode/contracts/workflow/worker-channel";
import { git, temporaryGit } from "@abracode/agents/git-transfer";
import { privateIndex, assertPlanDelta } from "@abracode/agents/plan-transfer";
type Patch = typeof PlanPatch.Type;
/** Retain the exact reviewed Explore delta using a private index in the controller's bare repository. */
export async function retainPlan(
  root: string,
  delta: Patch,
  change: ChangeName,
  assignment: WorkerAssignment,
) {
  await temporaryGit(async (temp) => {
    const index = join(temp, "index");
    await privateIndex(root, index, "read-tree", delta.before);
    if (delta.patch) {
      const file = join(temp, "plan.patch");
      await writeFile(file, delta.patch, { mode: 0o600 });
      await privateIndex(root, index, "apply", "--cached", "--binary", file);
    }
    const tree = (await privateIndex(root, index, "write-tree")).trim();
    if (tree !== delta.after) throw Error("Planning patch differs from the reported tree");
    await assertLegacyBrowserContent(root, delta.before, tree, [assignment]);
    await assertPlanDelta(root, delta.before, tree, change, true);
    const ref = "refs/abra/plans/" + assignment.session_id;
    if ((await git(root, "for-each-ref", "--format=%(objectname)", ref)) !== tree)
      await git(root, "update-ref", ref, tree, "");
  });
}
