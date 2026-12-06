import { IssueId } from "@abracode/contracts/identities";
import type { ResourceSelection } from "@abracode/contracts/web/resources";

const sections = {
  Overview: "summary",
  Plan: "plan",
  Activity: "activity",
  Reports: "reports",
  Preview: "preview",
  Verification: "verification",
} as const;

/** Build a browser entry point using the same resource selection as the workspace. */
export function inspectorUrl(
  base: string,
  issue: string,
  tab: keyof typeof sections | "Diff" = "Overview",
  options: {
    activity?: Extract<ResourceSelection, { action: "open_task" }>["activity"];
    file?: string;
  } = {},
) {
  const issue_id = IssueId.make(issue);
  const target =
    tab === "Diff"
      ? { action: "open_changes", issue_id, file: options.file }
      : { action: "open_task", issue_id, section: sections[tab], activity: options.activity };
  const url = new URL(base);
  url.searchParams.set("resource", JSON.stringify(target));
  if (tab === "Plan" && options.file) url.searchParams.set("file", options.file);
  return url.href;
}
