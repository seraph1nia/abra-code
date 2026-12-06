import { Effect } from "effect";
import assert from "node:assert/strict";
import { test, fixture } from "../helpers/coherence-browser.ts";

test("a general question gets an answer with an empty registry", async (t) => {
  const f = await fixture();
  t.onTestFinished(f.close);
  f.source.value = {
    ...f.source.value,
    projects: [],
    work: { ...f.source.value.work, work: [] },
  };
  const page = await f.browser.newPage();
  await page.goto(f.origin);
  const composer = page.getByRole("textbox", { name: "Message Abra" });
  await page.getByText(/Ask Abra a question below/).waitFor();
  await composer.fill("How do I choose a test for a small fix?");
  await composer.press("Enter");
  await page.getByText("I can help you build that.", { exact: true }).waitFor();
  assert.equal(f.source.submissions, 1);
  assert.deepEqual(f.source.value.projects, []);
  assert.deepEqual(f.source.value.work.work, []);
});

test("first-use diagnostics are reachable without a model turn", async (t) => {
  const f = await fixture();
  t.onTestFinished(f.close);
  f.source.value = { ...f.source.value, projects: [], outcome: "failed" };
  const page = await f.browser.newPage();
  for (const offline of [false, true]) {
    f.setObservationOffline(offline);
    await page.goto(f.origin);
    await page.getByText("Chat connection and model help", { exact: true }).click();
    await page.getByText("pnpm doctor", { exact: true }).waitFor();
    await page.getByText("pnpm auth", { exact: true }).waitFor();
    assert.equal(f.source.submissions, 0);
  }
});

test("Work reads prerequisites only after opening readiness for one project and workflow", async (t) => {
  const f = await fixture();
  t.onTestFinished(f.close);
  const observed: string[] = [];
  f.source.repositoryReadiness = (query) =>
    Effect.sync(() => {
      observed.push(query.repository_id + "/" + query.workflow);
      return {
        ...query,
        facts:
          query.workflow === "research-only"
            ? []
            : [
                {
                  prerequisite: "Verification commands",
                  status: "blocked" as const,
                  owner: "Repository maintainer",
                  consequence: "The fix needs independent checks before Review.",
                  next_action: "Choose the repository's check commands.",
                },
              ],
      };
    });
  const page = await f.browser.newPage();
  await page.goto(f.origin + "/work");
  await page.getByLabel("Project", { exact: true }).selectOption("fixture");
  await page.getByText("Check repository readiness", { exact: true }).waitFor();
  assert.deepEqual(observed, []);
  await page.getByText("Check repository readiness", { exact: true }).click();
  await page.getByText(/Verification commands · blocked/).waitFor();
  await page.getByText(/Repository maintainer · Choose/).waitFor();
  await page.getByLabel("Workflow", { exact: true }).selectOption("research-only");
  await page.getByText(/Repository setup and capacity checks passed/).waitFor();
  assert.deepEqual(observed, ["fixture/lightweight-fix", "fixture/research-only"]);
  assert.equal(f.source.submissions, 0);
});

test("Away syncs across tabs, preserves a draft and keeps bound decisions available", async (t) => {
  const f = await fixture();
  t.onTestFinished(f.close);
  const { OperatorPresence } = await import("../../src/workflow/operator-presence.ts");
  const { retainedExecution } = await import("../helpers/retained-execution.ts");
  const { Form } = await import("@opencode/schema/form");
  const { records } = await retainedExecution();
  const presence = new OperatorPresence(records);
  f.source.value = { ...f.source.value, presence: { revision: 0 } };
  f.source.changePresence = (input) =>
    presence.change(input).pipe(
      Effect.tap((result) =>
        Effect.sync(() => {
          f.source.value = { ...f.source.value, presence: result.state };
        }),
      ),
    );
  const page = await f.browser.newPage();
  const peer = await f.browser.newPage();
  await Promise.all([page.goto(f.origin), peer.goto(f.origin)]);
  const draft = page.getByLabel("Message Abra");
  await draft.fill("Keep these notes");
  await peer.getByRole("button", { name: "Mark away", exact: true }).click();
  await page.getByRole("button", { name: "Return", exact: true }).waitFor();
  const work = f.source.value.work.work[0]!;
  const form = (binding: string): (typeof f.source.value.forms)[number] => ({
    active: true,
    binding,
    checkpoint: {
      active: true,
      issue_id: work.issue_id,
      kind: "merge" as const,
      fingerprint: binding,
    },
    form: {
      id: Form.ID.make("frm_" + binding),
      sessionID: f.source.sessionID,
      title: "Approve " + binding,
      fields: [{ type: "boolean" as const, key: "authorize", required: true }],
    },
  });
  const first = form("first");
  f.source.value = { ...f.source.value, forms: [first], busy: true };
  await f.changed();
  const fresh = await f.browser.newPage();
  await fresh.goto(f.origin);
  await fresh.getByRole("button", { name: "Return", exact: true }).waitFor();
  assert.equal(await fresh.locator(".composer-attention-bar:visible").count(), 0);
  await fresh.goto(f.origin + "/attention#form-" + first.form.id + "-" + first.binding);
  await fresh.getByRole("link", { name: "Review decision and evidence" }).click();
  await fresh.getByRole("button", { name: "Approve merge", exact: true }).waitFor();
  assert.equal(f.replies.length, 0);
  await peer.getByRole("button", { name: "Return", exact: true }).click();
  await page.getByRole("button", { name: "Prepare return briefing in Chat" }).waitFor();
  assert.equal(await draft.inputValue(), "Keep these notes");
  assert.equal(await page.locator(".composer-attention-bar:visible").count(), 0);
  f.source.value = { ...f.source.value, forms: [first, form("second")] };
  await f.changed();
  await page.locator(".composer-attention-bar").getByText("Approve second").waitFor();
  assert.equal(f.replies.length, 0);
});

test("the merge reader ties each receipt to the bound revision after reload and supersession", async (t) => {
  const f = await fixture();
  t.onTestFinished(f.close);
  const { Form } = await import("@opencode/schema/form");
  const work = f.source.value.work.work[0]!;
  const a = "a".repeat(40),
    b = "b".repeat(40),
    c = "c".repeat(40);
  const comparison = "https://github.com/example/sample/compare/" + a + "..." + b;
  function select(head: string) {
    const form: (typeof f.source.value.forms)[number] = {
      active: true,
      binding: head,
      checkpoint: { active: true, kind: "merge", issue_id: work.issue_id, fingerprint: head },
      form: {
        id: Form.ID.make("frm_" + head[0]),
        title: "Merge candidate",
        sessionID: f.source.sessionID,
        fields: [{ type: "boolean", key: "authorize", required: true }],
      },
    };
    f.source.value = { ...f.source.value, forms: [form] };
    f.detailOverrides.set(work.issue_id, {
      intent: {
        goal: "Deliver the fix",
        criteria: [],
        revision_evidence: {
          target: head,
          previous: a,
          initial: false,
          comparison_url: comparison,
          verification: { fingerprint: "checks-a", match: "previous", passed: true },
          review: { fingerprint: "review-b", match: "target", passed: true },
        },
      },
    });
    return form;
  }
  const first = select(b);
  const p = await f.browser.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto(f.origin + "/attention#form-" + first.form.id + "-" + b);
  await p.getByRole("link", { name: "Review decision and evidence" }).click();
  const view = p.getByRole("region", { name: "Merge evidence" });
  await view
    .getByText("Controller checks · Passed on the predecessor. Target coverage is unconfirmed.")
    .waitFor();
  await view.getByText("Independent Review · Passed on the target.").waitFor();
  assert.equal(
    await view.getByRole("link", { name: "Compare these revisions" }).getAttribute("href"),
    comparison,
  );
  await p.reload();
  await view.getByText(b, { exact: true }).waitFor();
  select(c);
  await f.changed();
  await p.getByText("This decision has closed or changed.").waitFor();
  assert.equal(await p.getByRole("button", { name: "Approve merge", exact: true }).count(), 0);
  assert.equal(f.replies.length, 0);
});
