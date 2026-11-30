import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Effect } from "effect";
import { CrewError } from "../../src/domain.ts";
import { workspaceBrowserFixture } from "../helpers/workspace-browser.ts";
import type { AgentCatalog } from "@abracode/contracts/web/agent-settings";

const catalog: AgentCatalog = {
  agents: [
    {
      id: "engineering-specialist",
      revision: "fixture-2",
      description: "Investigate repository architecture",
      mode: "subagent",
      roles: ["explore"],
      tools: ["read", "search"],
      customTools: [{ id: "inspect-repository", revision: "3" }],
      skills: [{ name: "verification", preload: true }],
      instructions: [
        {
          kind: "file",
          path: "explore.md",
          content:
            "---\nname: fixture\n---\n# Exploration guidance\n\nUse **evidence**.\n\n- Read the repository\n- Report findings\n\n```ts\nconst safe = true;\n```",
        },
        { kind: "file", path: "missing.md", error: "Cannot read instruction source" },
        {
          kind: "inline",
          content:
            "## Inline guidance\n\nInspect `<script>` as plain text.\n\n<script>window.agentInstructionsExecuted = true</script>",
        },
      ],
      requiredSkills: [],
      requiredTools: [],
      deny: ["write"],
      dynamicContext: true,
    },
  ],
};

test("workspace links to read-only agent settings, including custom definitions and reloads", async (t) => {
  const f = await workspaceBrowserFixture();
  t.onTestFinished(f.close);
  f.source.agents = Effect.succeed(catalog);
  const page = await f.browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const mutations: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && new URL(request.url()).pathname.startsWith("/api/settings"))
      mutations.push(request.url());
  });
  await page.goto(f.origin);
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("heading", { name: "Agents", exact: true }).waitFor();
  await page.getByText("1 agent defined", { exact: true }).waitFor();
  await page.locator("summary").filter({ hasText: "engineering-specialist" }).click();
  await page.getByText("inspect-repository", { exact: true }).waitFor();
  assert.equal(await page.getByText("verification", { exact: true }).isVisible(), true);
  await page.getByText("explore.md", { exact: true }).waitFor();
  await page.getByRole("heading", { name: "Exploration guidance", exact: true }).waitFor();
  await page.getByRole("heading", { name: "Inline guidance", exact: true }).waitFor();
  assert.equal(
    await page.locator('.agent-instruction-content [data-streamdown="strong"]').textContent(),
    "evidence",
  );
  assert.equal(
    await page.getByRole("listitem").filter({ hasText: "Report findings" }).isVisible(),
    true,
  );
  assert.equal(
    await page
      .locator('.agent-instruction-content [data-streamdown="code-block"] code')
      .textContent(),
    "const safe = true;",
  );
  assert.equal(
    await page.getByText("Inspect <script> as plain text.", { exact: true }).isVisible(),
    true,
  );
  assert.equal(
    await page.getByText("Cannot read instruction source", { exact: true }).isVisible(),
    true,
  );
  assert.equal(await page.locator(".agent-instruction-content script").count(), 0);
  assert.equal(await page.evaluate(() => "agentInstructionsExecuted" in window), false);
  assert.equal(await page.getByText("name: fixture", { exact: true }).count(), 0);
  assert.equal(
    await page.getByText("Provided dynamically for each assignment", { exact: true }).isVisible(),
    true,
  );
  assert.equal(
    await page.getByRole("main").locator("input,textarea,select,[contenteditable=true]").count(),
    0,
  );
  const response = await page.reload();
  assert.equal(response?.status(), 200);
  await page.getByText("1 agent defined", { exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("summary").click();
  await page.getByRole("heading", { name: "Exploration guidance", exact: true }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.getByRole("link", { name: "Chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message Abra" }).waitFor();
  assert.deepEqual(mutations, []);
  assert.equal(f.source.submissions + f.source.stops + f.source.replies, 0);
});

test("settings handles unavailable catalogs, retry and an empty installation without loading the workspace", async (t) => {
  const f = await workspaceBrowserFixture();
  t.onTestFinished(f.close);
  f.source.agents = Effect.fail(new CrewError("WEB_NATIVE_UPDATE_REQUIRED", "Old native plugin"));
  const page = await f.browser.newPage();
  const workspaceRequests: string[] = [];
  page.on("request", (request) => {
    if (/\/api\/(bootstrap|copilotkit)/.test(request.url())) workspaceRequests.push(request.url());
  });
  await page.goto(`${f.origin}/settings`);
  await page.getByRole("alert").filter({ hasText: "Restart the service" }).waitFor();
  f.source.agents = Effect.succeed({ agents: [] });
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await page.getByText("No agents are defined in this installation.", { exact: true }).waitFor();
  assert.deepEqual(workspaceRequests, []);
  assert.equal(f.source.submissions + f.source.stops + f.source.replies, 0);
  const post = await fetch(`${f.origin}/api/settings/agents`, {
    method: "POST",
    headers: { origin: f.origin },
  });
  assert.equal(post.status, 404);
});

test("settings lists every registered repository and preserves the section on reload and back", async (t) => {
  const f = await workspaceBrowserFixture();
  t.onTestFinished(f.close);
  const path = "/repositories/" + "long-checkout-name-".repeat(8);
  f.source.value = {
    ...f.source.value,
    projects: [
      { id: "web", name: "Web app", path },
      { id: "archive", name: "archive" },
    ],
  };
  const page = await f.browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${f.origin}/settings`);
  const nav = page.getByRole("navigation", { name: "Settings", exact: true });
  await nav.getByRole("link", { name: "Repositories" }).click();
  await page.getByText("2 repositories onboarded").waitFor();
  const list = page.getByRole("main").getByRole("list");
  assert.deepEqual(await list.locator("strong").allTextContents(), ["archive", "Web app"]);
  await list.getByText("web", { exact: true }).waitFor();
  await list.getByText(path, { exact: true }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.equal(await nav.locator('a[aria-current="page"]').textContent(), "Repositories");
  const response = await page.reload();
  assert.equal(response?.status(), 200);
  await page.getByText(path, { exact: true }).waitFor();
  await nav.getByRole("link", { name: "Agents" }).click();
  await page.getByRole("heading", { name: "Agents", exact: true }).waitFor();
  await page.goBack();
  await page.getByRole("heading", { name: "Repositories", exact: true }).waitFor();
  await page.setViewportSize({ width: 1440, height: 1000 });
  const home = page.getByRole("link", { name: "AbraCode main chat" });
  await home.locator(".brand-mark").click();
  await page.getByRole("textbox", { name: "Message Abra" }).waitFor();
  await page.goBack();
  await home.getByText("AbraCode", { exact: true }).click();
  await page.getByRole("textbox", { name: "Message Abra" }).waitFor();
});

test("repository settings retries a failed registry read and displays an empty registry", async (t) => {
  const f = await workspaceBrowserFixture();
  t.onTestFinished(f.close);
  f.source.repositories = Effect.fail(new CrewError("PROJECTS_UNAVAILABLE", "Read failed"));
  const page = await f.browser.newPage();
  const requests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/")) requests.push(path);
  });
  await page.goto(`${f.origin}/settings/repositories`);
  await page.getByRole("alert").waitFor();
  f.source.repositories = Effect.succeed([]);
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await page.getByText("No repositories have been onboarded yet.", { exact: true }).waitFor();
  assert.deepEqual(new Set(requests), new Set(["/api/settings/repositories"]));
});

test("worker settings shows assignments, pod readiness and actor placement and refreshes each source", async (t) => {
  const f = await workspaceBrowserFixture();
  t.onTestFinished(f.close);
  const worker = "worker-" + "a".repeat(55);
  const actor = "abra-" + "b".repeat(44);
  const environment = {
    id: "pool",
    repositories: ["api"],
    workers: [{ name: worker, pool: "lightweight", status: "ready" }],
    actors: [
      {
        name: actor,
        uid: "uid",
        status: "running",
        issue: "parse-12",
        worker,
        purpose: "Issue workspace" as const,
      },
    ],
  };
  const inventory = {
    observed_at: "2026-11-28T12:00:00Z",
    assignments: [
      {
        issue: "parse-12",
        repository: "api",
        role: "review",
        status: "active",
        runtime: "Substrate" as const,
        session: "ses_review",
      },
    ],
    environments: [environment],
  };
  f.source.workerInventory = Effect.succeed(inventory);
  const page = await f.browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(f.origin + "/settings");
  await page.getByRole("link", { name: "Workers & actors" }).click();
  await page
    .getByRole("listitem")
    .filter({ hasText: "ses_review" })
    .getByText("api · review · Substrate")
    .waitFor();
  await page.getByRole("listitem").filter({ hasText: "lightweight" }).getByText("ready").waitFor();
  const placement = page.getByRole("listitem").filter({ hasText: actor });
  await placement.getByText("running").waitFor();
  await placement.getByText(worker).waitFor();
  await placement.getByText("parse-12 · Issue workspace").waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.reload();
  await page.getByText(actor).waitFor();
  f.source.workerInventory = Effect.succeed({
    ...inventory,
    assignments: [],
    environments: [{ ...environment, actors: [], workers: null }],
  });
  await page.getByRole("button", { name: "Refresh retained evidence" }).click();
  await page.getByText("Worker pod status is unavailable.").waitFor();
  await page.getByText("No actors in this environment.").waitFor();
  await page.getByText("No current worker assignments.").waitFor();
  assert.equal(f.source.submissions + f.source.stops + f.source.replies, 0);
});
