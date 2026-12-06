import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { NativeHarness } from "../native-harness.ts";
import { eventually } from "../native-timing.ts";
import type { TrialContext } from "../../evaluation/context.ts";
import type { MigrationFixture } from "../../evaluation/migration.ts";

export async function acceptedMissionCheck(
  h: NativeHarness,
  campaign_id: string,
  stage: string,
  request_id: string,
) {
  const started = await h.invoke("abra_work_check_campaign", {
    action: "start",
    campaign_id,
    stage,
    request_id,
  });
  return eventually(async () => {
    const check = await h.invoke("abra_work_check_campaign", {
      action: "status",
      operation_id: started.operation_id,
    });
    if (check.state === "retired" && (check.error || check.stop_requested))
      throw Object.assign(Error(`Check refused: ${check.error}`), { terminal: true });
    return check.accepted ? check : undefined;
  }, 120000);
}

/** External administrator of owned fixture refs; never changes the controller's receipts. */
export function publicationDrift(
  h: NativeHarness,
  context: TrialContext,
  fixture: MigrationFixture,
  profile: string,
  campaign: string,
  expansion: any,
) {
  let moved = false,
    restored = false;
  const point = profile === "preflight-drift" ? "before" : "after";
  const marker = join(h.evidenceDirectory!, `publication-fault-${point}.json`);
  const ref = `refs/heads/${expansion.branch}`;
  const git = (...args: string[]) => context.command(["git", ...args], fixture.paths.api);
  const restore = async () => {
    await git(
      "push",
      `--force-with-lease=${ref}:${fixture.heads.A0}`,
      "origin",
      `${expansion.delivered_commit}:${ref}`,
    );
    restored = true;
    const checks = [];
    for (const stage of ["expand", "migrate"])
      checks.push(await acceptedMissionCheck(h, campaign, stage, `restored-${point}-${stage}`));
    return checks;
  };
  return {
    async poll() {
      if (moved) return;
      const intent = await readFile(marker, "utf8").catch(() => undefined);
      if (!intent) return;
      await git("fetch", "origin", ref);
      await git(
        "push",
        `--force-with-lease=${ref}:${expansion.delivered_commit}`,
        "origin",
        `${fixture.heads.A0}:${ref}`,
      );
      moved = true;
      await writeFile(marker + ".release", "release\n", { flag: "wx", mode: 0o600 });
    },
    async recover(current: any) {
      if (!moved || restored) return undefined;
      assert.equal(
        current.delivered_commit,
        undefined,
        "Observed preflight must refuse the destination write",
      );
      const remote = await git("ls-remote", "origin", `refs/heads/${current.branch}`);
      assert.equal(remote, "");
      assert.ok(current.approval_receipts.some((a: any) => a.authorized_at));
      assert.ok(current.review_receipt?.passed);
      const checks = await restore();
      await h.invoke("abra_work_control", {
        issue_id: current.issue_id,
        action: "retry",
        request_id: "restored-publication",
      });
      return {
        kind: "preflight-drift",
        refused: true,
        preserved_approval: true,
        restored_ref: ref,
        checks,
      };
    },
    async postflight(current: any) {
      assert.ok(moved, "Drift must be injected between the declared last read and push");
      assert.ok(current.delivered_commit, "The actual postflight write must remain retained");
      assert.equal(current.retirement?.actors, "confirmed");
      assert.equal(current.campaign_stale?.code, "CAMPAIGN_STALE");
      await assert.rejects(
        h.invoke("abra_work_check_campaign", {
          action: "start",
          campaign_id: campaign,
          stage: "contract",
          request_id: "stale-contract",
        }),
      );
      const checks = await restore();
      return {
        kind: "postflight-drift",
        actual_write: current.delivered_commit,
        annotation: current.campaign_stale,
        restored_ref: ref,
        checks,
        prevention_claim: false,
      };
    },
  };
}
