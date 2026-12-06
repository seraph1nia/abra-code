import assert from "node:assert/strict";
import { Effect, Exit, Scope } from "effect";
import { test } from "vite-plus/test";
import { AbsolutePath } from "@abracode/contracts/identities";
import { launchReportBrowser } from "@abracode/report-renderer/browser";
import { NativeWebBackend } from "../../src/web/backend.ts";
import { workspaceServer } from "../../src/web/server.ts";
import { startNativeHarness } from "../e2e/native-harness.ts";

test(
  "returning through native Chat reads the interval in a conversation with earlier controller messages",
  { timeout: 120000 },
  async (t) => {
    const h = await startNativeHarness(t, { journey: "operator-return" });
    await h.client.session.prompt({
      sessionID: h.supervisor.id,
      text: "What AbraCode work is currently retained?",
    });
    await h.client.session.wait({ sessionID: h.supervisor.id });
    await h.invoke("abra_project_onboard", {
      action: "register",
      id: "api",
      path: h.projects[1],
      delivery: "branch",
    });
    const { issue } = await h.invoke("abra_work_create", {
      repository_id: "api",
      title: "Queued briefing example",
      description: "Inspect the fixture.",
      request_id: "queued-example",
    });
    const scope = await Effect.runPromise(Scope.make());
    t.onTestFinished(() => Effect.runPromise(Scope.close(scope, Exit.void)));
    const backend = new NativeWebBackend(
      AbsolutePath.make(h.home),
      h.supervisor.id,
      Effect.succeed({
        url: "http://127.0.0.1:" + h.port,
        auth: { type: "basic" as const, username: "opencode", password: h.password },
      }),
    );
    const web = await Effect.runPromise(
      workspaceServer({ port: 0, backend }).pipe(Effect.provideService(Scope.Scope, scope)),
    );
    const browser = await launchReportBrowser();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage();
    await page.goto(web.origin);
    await page.getByRole("button", { name: "Mark away", exact: true }).click();
    await page.getByRole("button", { name: "Return", exact: true }).click();
    await page.getByRole("button", { name: "Prepare return briefing in Chat" }).click();
    assert.match(
      await page.getByRole("textbox", { name: "Message Abra" }).inputValue(),
      /absence 1/,
    );
    await page.getByRole("button", { name: "Send message" }).click();
    const sources = page
      .locator(".native-tool-observation summary")
      .filter({ hasText: "Briefing sources" })
      .last();
    await sources.click({ timeout: 30000 }).catch(async (error) => {
      throw new Error(
        "Missing return briefing links. Transcript: " +
          (
            await page
              .locator(".native-tool-observation, .message-text, [role=alert]")
              .allTextContents()
          )
            .join(" | ")
            .slice(-2000),
        { cause: error },
      );
    });
    await page
      .getByRole("button", { name: /Queued briefing example ·/ })
      .last()
      .click();
    await page.waitForURL((url) => url.searchParams.get("issue") === issue.id);
  },
);
