import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import type { Schema } from "effect";
import { test } from "vite-plus/test";
import { WorkerMailbox } from "../../src/worker-mailbox.ts";

test("an issue actor can rebind once from the exact preceding session, including after restart", async () => {
  const values = new Map<string, Schema.Json>();
  const storage = {
    get: async (key: string) => values.get(key),
    set: async (key: string, value: Schema.Json) => {
      values.set(key, value);
    },
    remove: async (key: string) => {
      values.delete(key);
    },
    scan: async () => ({ entries: [] }),
  };
  const mailbox = new WorkerMailbox(storage);
  const first = {
    browser_layout: "external-v1" as const,
    actor_uid: randomUUID(),
    issue_id: "issue",
    execution_id: "execution",
    generation: 0,
    role: "explore",
    session_id: "ses_explore",
    prompt_id: "msg_explore",
  };
  const next = { ...first, role: "apply", session_id: "ses_apply", prompt_id: "msg_apply" };
  await mailbox.bind(first);
  await assert.rejects(mailbox.bind(next));
  await assert.rejects(mailbox.bind({ previous: { ...first, generation: 1 }, assignment: next }));
  await assert.rejects(
    mailbox.bind({ previous: first, assignment: { ...next, issue_id: "foreign" } }),
  );
  await mailbox.bind({ previous: first, assignment: next });
  const resumed = new WorkerMailbox(storage);
  await resumed.bind({ previous: first, assignment: next });
  await assert.rejects(resumed.assertBound(first));
  await assert.rejects(resumed.bind({ previous: next, assignment: first }));
  assert.deepEqual(await resumed.assignment(), next);
});

test("a committed question survives a dropped event and a lost acknowledgement", async () => {
  const values = new Map<string, Schema.Json>();
  const storage = {
    get: async (key: string) => values.get(key),
    set: async (key: string, value: Schema.Json) => {
      values.set(key, value);
    },
    remove: async (key: string) => {
      values.delete(key);
    },
    scan: async ({ prefix }: { prefix?: string }) => ({
      entries: [...values]
        .filter(([key]) => key.startsWith(prefix ?? ""))
        .map(([key, value]) => ({ key, value })),
    }),
  };
  let notify!: () => void;
  const pending = new Promise<void>((resolve) => {
    notify = resolve;
  });
  const mailbox = new WorkerMailbox(storage, async () => {
    notify();
    throw Error("Dropped notification");
  });
  const assignment = await mailbox.bind({
    browser_layout: "external-v1" as const,
    actor_uid: randomUUID(),
    issue_id: "issue",
    execution_id: "execution",
    generation: 0,
    role: "apply",
    session_id: "ses_apply",
    prompt_id: "msg_apply",
  });
  const report = {
    assignment,
    tool: "worker_question",
    input: {
      key: "scope",
      generation: 0,
      scope: "parser",
      question: "Include integers?",
      owner: "user",
    },
    agent: "build",
    message_id: "msg_question",
    call_id: "call_scope",
  };
  const detached = new AbortController();
  const left = mailbox.submit(report, detached.signal);
  const submitted = mailbox.submit(report, AbortSignal.timeout(5000));
  await pending;
  detached.abort();
  await assert.rejects(left, /interrupted/);
  assert.deepEqual((await new WorkerMailbox(storage).poll(assignment)).report, report);
  const id = [...values.keys()]
    .find((key) => key.startsWith("requests/"))!
    .slice("requests/".length);
  const receipt = { id, assignment, response: { accepted: true } };
  await mailbox.answer(receipt);
  assert.deepEqual(await submitted, receipt.response);
  const resumed = new WorkerMailbox(storage);
  assert.deepEqual(await resumed.answer(receipt), { id });
  assert.deepEqual(await resumed.submit(report, AbortSignal.timeout(5000)), receipt.response);
  assert.deepEqual(await resumed.poll(assignment), { report: null });
  assert.equal([...values.keys()].filter((key) => key.startsWith("answers/")).length, 1);
  const waiting = resumed.submit(
    { ...report, call_id: "call_other" },
    new AbortController().signal,
  );
  const rejected = assert.rejects(waiting, /interrupted|closed/);
  await resumed.close();
  await rejected;
  await mailbox.close();
});

test("worker contracts reject malformed handoffs and evidence", async () => {
  const {
    workerChannel: { methods },
  } = await import("@abracode/contracts/workflow/worker-channel");
  const assignment = {
    browser_layout: "external-v1" as const,
    role: "apply",
    actor_uid: randomUUID(),
    issue_id: "issue",
    execution_id: "execution",
    generation: 0,
    session_id: "ses_foo",
    prompt_id: "msg_foo",
  };
  const base = "a".repeat(40);
  assert.ok(
    (
      await methods.candidate.input["~standard"].validate({
        assignment,
        base,
        additional: "invalid",
      })
    ).issues,
  );
  assert.ok(
    (
      await methods.candidate.output["~standard"].validate({
        assignment,
        base,
        head: "wrong",
        data: "abc",
      })
    ).issues,
  );
  assert.ok(
    (await methods.check.output["~standard"].validate({ state: "complete", result: null })).issues,
  );
  assert.ok(
    (await methods.answer.input["~standard"].validate({ assignment, id: "short", response: true }))
      .issues,
  );
});
