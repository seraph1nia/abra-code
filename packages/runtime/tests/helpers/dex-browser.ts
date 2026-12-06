import assert from "node:assert/strict";
import type { Page } from "playwright-core";
export async function signIn(
  page: Page,
  origin: string,
  account: string,
  options: { status?: number; switchAccount?: boolean } = {},
) {
  await page.bringToFront();
  for (let attempt = 0; ; attempt++) {
    try {
      await page.goto(options.switchAccount ? origin + "/auth/login" : origin);
      if (!options.switchAccount)
        await page.getByRole("link", { name: "Sign in with Dex" }).click();
      await page.getByRole("textbox", { name: "Email Address" }).fill(account + "@example.test");
      await page.getByLabel("Password").fill("abra-demo");
      const [callback] = await Promise.all([
        page.waitForResponse((response) => response.url().startsWith(origin + "/auth/callback?"), {
          timeout: 8_000,
        }),
        page.getByRole("button", { name: "Login" }).click(),
      ]);
      assert.equal(
        callback.status(),
        options.status ?? 200,
        "Unexpected Abra callback status for " + account,
      );
      return;
    } catch (error) {
      const current = new URL(page.url());
      const text = await page
        .locator("body")
        .innerText({ timeout: 1_000 })
        .catch(() => "");
      // Restart the whole exchange after a browser network change or a discarded Dex session.
      if (attempt < 2 && /ERR_NETWORK_CHANGED|User session error\./.test(text + String(error)))
        continue;
      throw new Error(
        `Dex sign-in for ${account} stopped at ${current.origin}${current.pathname}: ${text.slice(0, 300)}`,
        { cause: error },
      );
    }
  }
}
