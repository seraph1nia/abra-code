import { inspectorUrl } from "../../helpers/inspector-url.ts";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { connect, type Socket } from "node:net";
import { once } from "node:events";
import { Effect } from "effect";
import { PreviewGateway } from "../../../src/sandbox/preview-gateway.ts";
import { test, fixture, screenshot } from "../../helpers/coherence-browser.ts";

test("lazy sandbox previews isolate app origins and preserve drafts across both inspector layouts", async (t) => {
  const f = await fixture();
  t.onTestFinished(f.close);
  const gateway = new PreviewGateway();
  t.onTestFinished(() => gateway.close());
  const connections = new Set<Socket>();
  let blockFrames = false;
  const app = createServer((req, res) => {
    if (blockFrames) {
      res.setHeader("x-frame-options", "DENY");
    }
    if (req.url === "/submit") {
      res.end("Form submitted");
      return;
    }
    res.setHeader("content-type", "text/html");
    res.end(
      `<!doctype html><h1>Live sandbox app</h1><form action="/submit" method="post"><button>Submit app</button></form><script>localStorage.setItem('preview','own');document.cookie='preview=own; Path=/; SameSite=None; Secure; Partitioned';document.cookie='shared=bad; Domain=localhost; Path=/';try{parent.parent.document.body;document.body.dataset.parent='allowed'}catch{document.body.dataset.parent='denied'}</script>`,
    );
  });
  app.on("connection", (socket) => {
    connections.add(socket);
    socket.on("close", () => connections.delete(socket));
  });
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  const address = app.address();
  assert.ok(address && typeof address !== "string");
  t.onTestFinished(async () => {
    for (const socket of connections) socket.destroy();
    await new Promise<void>((resolve) => app.close(() => resolve()));
  });
  const target = (key: string) => ({
    key,
    validate: async () => {},
    connect: async (signal: AbortSignal) => {
      const socket = connect({ port: address.port, host: "127.0.0.1", signal });
      await once(socket, "connect");
      return { socket, close: () => socket.destroy() };
    },
  });
  const url = await gateway.address(target("writer"));
  const peer = await gateway.address(target("peer"));
  let reads = 0;
  f.source.preview = () =>
    Effect.sync(() => {
      reads++;
      return {
        state: "configured" as const,
        url,
        message: "App HTTP route responded; embedding unconfirmed.",
      };
    });
  const page = await f.browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(inspectorUrl(f.origin + "/", "abra-web", "Diff"));
  await page.locator('[data-diff-renderer="pierre"]').waitFor();
  assert.equal(reads, 0, "opening another tab must not acquire a preview");
  const draft = page.getByRole("textbox", { name: "Message Abra" });
  await draft.fill("Keep this draft");
  await page.getByRole("tab", { name: "Preview", exact: true }).click();
  const inner = page
    .frameLocator('iframe[title="Application preview"]')
    .frameLocator('iframe[title="Sandbox app"]');
  await inner.getByRole("heading", { name: "Live sandbox app" }).waitFor();
  assert.equal(await inner.locator("body").getAttribute("data-parent"), "denied");
  assert.equal(await inner.locator("body").evaluate(() => localStorage.getItem("preview")), "own");
  assert.match(await inner.locator("body").evaluate(() => document.cookie), /preview=own/);
  assert.equal(await page.evaluate(() => localStorage.getItem("preview")), null);
  assert.doesNotMatch(await page.evaluate(() => document.cookie), /preview=own/);
  const peerPage = await page.context().newPage();
  await peerPage.goto(peer + "/headers");
  assert.equal(await peerPage.evaluate(() => localStorage.getItem("preview")), "own");
  // The app's attempt to set a parent-domain cookie must not cross previews.
  const allCookies = await page.context().cookies(peer);
  assert.ok(
    !allCookies.some((cookie) => cookie.name === "shared" && cookie.domain === ".localhost"),
  );
  await peerPage.evaluate(() => localStorage.setItem("preview", "peer"));
  await peerPage.close();
  assert.equal(await inner.locator("body").evaluate(() => localStorage.getItem("preview")), "own");
  const link = page.getByRole("link", { name: "Open in browser", exact: true });
  assert.equal(await link.getAttribute("href"), url);
  const previousFrame = await page.locator('iframe[title="Application preview"]').elementHandle();
  assert.ok(previousFrame);
  await page.getByRole("button", { name: "Reload app" }).click();
  // The old heading remains visible until React replaces the keyed iframe.
  // Wait for that replacement before submitting inside the new document.
  await page.waitForFunction((frame) => !frame.isConnected, previousFrame);
  await previousFrame.dispose();
  await inner.getByRole("heading", { name: "Live sandbox app" }).waitFor();
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) => response.url() === url + "/submit" && response.request().method() === "POST",
    ),
    inner.getByRole("button", { name: "Submit app" }).press("Enter"),
  ]);
  assert.equal(response.status(), 200);
  assert.equal(await response.text(), "Form submitted");
  await response.frame().waitForURL(url + "/submit");
  await inner.getByText("Form submitted", { exact: true }).waitFor();
  await page.getByRole("tab", { name: "Diff", exact: true }).click();
  assert.equal(await page.locator('iframe[title="Application preview"]').count(), 0);
  assert.equal(await draft.inputValue(), "Keep this draft");
  await page.goto(inspectorUrl(f.origin + "/work", "abra-web", "Preview"));
  await inner.getByRole("heading", { name: "Live sandbox app" }).waitFor();
  await screenshot(page, "sandbox-preview-desktop.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("tab", { name: "Preview", exact: true }).waitFor();
  await inner.getByRole("heading", { name: "Live sandbox app" }).waitFor();
  await screenshot(page, "sandbox-preview-mobile.png");
  blockFrames = true;
  const blocked = page.waitForResponse(
    (response) => response.url() === url + "/" && response.headers()["x-frame-options"] === "DENY",
  );
  await page.getByRole("button", { name: "Reload app" }).click();
  await blocked;
  assert.equal(
    await page.getByRole("link", { name: "Open in browser", exact: true }).getAttribute("href"),
    url,
  );
  await page
    .getByText("App HTTP route responded; embedding unconfirmed.", { exact: true })
    .waitFor();
  f.source.preview = () =>
    Effect.succeed({ state: "inactive", message: "Writer paused. Resume work explicitly." });
  await page.reload();
  await page.getByText("Writer paused. Resume work explicitly.", { exact: true }).waitFor();
  assert.equal(await page.locator('iframe[title="Application preview"]').count(), 0);
  f.source.preview = () =>
    Effect.succeed({ state: "unconfigured", message: "Declare a preview port for new work." });
  await page.reload();
  await page.getByText("Declare a preview port for new work.", { exact: true }).waitFor();
  assert.equal(f.source.stops, 0);
  assert.equal(f.source.submissions, 0);
});
