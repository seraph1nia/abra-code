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
