import { inspectorUrl } from "../helpers/inspector-url.ts";
import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Form } from "@opencode/schema/form";
import { workspaceBrowserFixture } from "../helpers/workspace-browser.ts";
import { missionView } from "../helpers/mission-view.ts";

for (const width of [1440, 390])
  test(
    "mission navigation preserves evidence, draft and selection at " + width + " CSS pixels",
    async (t) => {
      const f = await workspaceBrowserFixture();
      t.onTestFinished(f.close);
      const mission = missionView();
      const selection = { id: mission.id, controller_id: mission.controller_id };
      f.missions.set(mission.controller_id + ":" + mission.id, mission);
      f.detailOverrides.set("abra-web", { mission: selection });
      f.source.value = {
        ...f.source.value,
        forms: [
          {
            active: true,
            binding: "mission-scope",
            checkpoint: {
              active: true,
              issue_id: f.source.value.work.work[0]!.issue_id,
              kind: "plan",
              fingerprint: "fixture-plan",
            },
            form: {
              id: Form.ID.make("frm_mission_scope"),
              sessionID: f.source.sessionID,
              title: "Approve API expansion",
              metadata: {},
              fields: [{ key: "authorize", type: "boolean", required: true }],
            },
          },
        ],
      };
      const page = await f.browser.newPage({ viewport: { width, height: 900 } });
      page.setDefaultTimeout(7000);
      await page.goto(f.origin);
      await page.getByLabel("Message Abra").fill("Keep the migration question");
      await page.goto(inspectorUrl(f.origin + "/", "abra-web", "Overview"));
      await page.getByRole("link", { name: "Open this mission" }).click();
      const canvas = page.getByRole("article", { name: "Mission canvas" });
      await canvas.waitFor();
      assert.match(
        await canvas.innerText(),
        /Approve the exact API expansion scope|needs human authorization/,
      );
      await page.getByRole("link", { name: "Review exact plan decision" }).click();
      await page.getByRole("heading", { name: "Approve API expansion" }).waitFor();
      await page.getByRole("button", { name: "Close inspector", exact: true }).click();
      await canvas.waitFor();
      const issue = canvas.getByRole("button", { name: "Expand API identity", exact: true });
      await issue.focus();
      const readingPosition = await canvas.evaluate((element) => {
        const collection = element.closest<HTMLElement>(".collection-page")!;
        collection.scrollTop = Math.min(120, collection.scrollHeight - collection.clientHeight);
        return collection.scrollTop;
      });
      assert.ok(readingPosition > 0, "The reader has a real scroll position to preserve");
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Close inspector", exact: true }).click();
      await page.waitForFunction(
        () => document.activeElement?.textContent === "Expand API identity",
      );
      await page.waitForFunction(
        (top) =>
          document.querySelector<HTMLElement>(".collection-page:has(.mission-canvas)")
            ?.scrollTop === top,
        readingPosition,
      );
      await page.reload();
      await canvas.waitFor();
      if (width === 1440)
        assert.equal(
          await page.getByLabel("Message Abra").inputValue(),
          "Keep the migration question",
        );
      f.source.value = { ...f.source.value, forms: [] };
      f.missions.set(mission.controller_id + ":" + mission.id, missionView(true));
      await f.changed();
      await canvas.getByText("COMPATIBILITY_FAILED", { exact: false }).waitFor();
      assert.match(await canvas.innerText(), /Delivered|Delivery/);
      assert.match(await canvas.innerText(), /This stage has no current accepted receipt/);
      await canvas.getByRole("link", { name: "Check 1: retired, historical or pending" }).click();
      await page.reload();
      await canvas.waitFor();
      assert.match(page.url(), /campaign-check-fixture/);
      f.failedReads.add("mission");
      await page.getByRole("button", { name: "Refresh retained evidence" }).click();
      await page.getByText("Showing the last successful observation.").waitFor();
      f.failedReads.delete("mission");
      const foreign = JSON.stringify({ mission: { ...selection, controller_id: "0".repeat(64) } });
      await page.goto(f.origin + "/work?collection=" + encodeURIComponent(foreign));
      await page
        .getByText("Mission unavailable. Open a mission from an issue in this workspace.")
        .waitFor();
      assert.equal(await page.getByRole("article", { name: "Mission canvas" }).count(), 0);
      assert.equal(f.source.submissions, 0);
    },
  );
