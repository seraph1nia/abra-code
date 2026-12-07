import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Effect } from "effect";
import { nativeDomain } from "../../../src/opencode/native-call.ts";
import { Ax } from "../../../src/sandbox/ax.ts";
import { MessageId, SessionId } from "@abracode/contracts/identities";
import { observePromptAdmissions } from "../../../src/opencode/session-observer.ts";
import { nativeLogTrace } from "../../helpers/native-log-trace.ts";
import type { NativeHarness } from "../native-harness.ts";

export async function recoverLostPrompt(h: NativeHarness, issue: string) {
  const marker = await readFile(join(h.home, "accepted-remote-prompt.json"), "utf8").catch(
    () => undefined,
  );
  if (!marker) return undefined;
  const receipt = JSON.parse(marker);
  const execution = () => {
    const db = new DatabaseSync(join(h.home, ".abracode/work.sqlite"), { readOnly: true });
    try {
      return JSON.parse(
        String(
          db.prepare("SELECT record FROM execution_checkpoints WHERE issue_id = ?").get(issue)!
            .record,
        ),
      );
    } finally {
      db.close();
    }
  };
  const before = execution();
  const route = before.sandbox_actor.current;
  assert.equal(route.assignment.session_id, receipt.id);
  assert.equal(route.assignment.prompt_id, receipt.message);
  await h.restart(5000);
  const after = execution();
  assert.equal(after.sandbox_actor.current.assignment.actor_uid, route.assignment.actor_uid);
  assert.equal(after.sandbox_actor.current.assignment.session_id, receipt.id);
  assert.equal(after.sandbox_actor.current.assignment.prompt_id, receipt.message);
  const tasks = new Ax(route.environment);
  let original_messages: number;
  let nativeObservation: unknown;
  try {
    const actor = {
      name: route.name,
      uid: route.assignment.actor_uid,
      profile_uid: route.profile_uid,
      ax: route.ax,
    };
    const messages = await Effect.runPromise(
      tasks.withClient(actor, (c) => nativeDomain(c.session).context({ sessionID: receipt.id })),
    );
    original_messages = messages.filter(
      (m) => m.id === receipt.message && m.type === "user",
    ).length;
    assert.equal(original_messages, 1);
    const original = messages.find((m) => m.id === receipt.message && m.type === "user");
    assert.ok(original?.type === "user");
    nativeObservation = await Effect.runPromise(
      tasks.withClient(actor, (client) =>
        Effect.all({
          log: nativeLogTrace(client, SessionId.make(receipt.id), 0).pipe(Effect.result),
          admission: observePromptAdmissions(client.session, client, SessionId.make(receipt.id), [
            { prompt_id: MessageId.make(receipt.message), prompt: original.text },
          ]).pipe(Effect.map((result) => result.get(MessageId.make(receipt.message)))),
        }),
      ),
    );
  } finally {
    tasks.close();
  }
  const proof = {
    kind: "lost-native-prompt-reply",
    issue_id: issue,
    actor_uid: route.assignment.actor_uid,
    session_id: receipt.id,
    prompt_id: receipt.message,
    original_messages,
    nativeObservation,
    replacement_allocations: 0,
  };
  await writeFile(
    join(h.evidenceDirectory!, "native-E5.json"),
    JSON.stringify({ disposition: "pass", ...proof }, null, 2) + "\n",
    { mode: 0o600, flag: "wx" },
  );
  return proof;
}
