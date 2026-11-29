import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { request } from "node:https";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";

const [phase, client, records] = process.argv.slice(2);
const actor = JSON.parse(readFileSync(join(records, "actor.json"), "utf8"));
const identity = readFileSync(join(client, "client.pem"));
const retained = join(records, "assignment.json");
const text = "Lost-reply parser fixture. Record exactly one edit in /workspace/edits.";
const dropped = new Error("Submission reply lost");

function native(method, path, body, dropReply = false) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: "127.0.0.1",
        port: Number(process.env.ABRA_PROOF_HTTP_PORT || 18445),
        servername: "atenet-router.ate-system.svc",
        ca: readFileSync(join(client, "ca.pem")),
        cert: identity,
        key: identity,
        method,
        path,
        auth: "opencode:" + readFileSync(join(records, "password"), "utf8").trim(),
        headers: {
          "content-type": "application/json",
          "ate-target-actor": "abra-lightweight/" + actor.metadata.name,
        },
      },
      (res) => {
        if (dropReply && res.statusCode === 200) {
          res.destroy();
          reject(dropped);
          return;
        }
        let value = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          value += chunk;
        });
        res.on("error", reject);
        res.on("end", () =>
          res.statusCode === 200
            ? resolve(value)
            : reject(new Error("OpenCode HTTP " + res.statusCode)),
        );
      },
    );
    req.setTimeout(15000, () => req.destroy(new Error("OpenCode request timed out")));
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
async function eventually(read) {
  const until = Date.now() + 45000;
  for (;;) {
    try {
      return await read();
    } catch (error) {
      if (Date.now() >= until) throw error;
      await setTimeout(250);
    }
  }
}
if (phase === "submit") {
  await eventually(() => native("GET", "/api/session?limit=1"));
  const session = JSON.parse(
    await native("POST", "/api/session", {
      location: { directory: "/workspace" },
      title: "Parser proof",
      model: { providerID: "fixture", id: "parser" },
    }),
  ).data.id;
  const prompt = "msg_" + randomBytes(14).toString("hex");
  writeFileSync(retained, JSON.stringify({ actor: actor.metadata.uid, session, prompt, text }), {
    flag: "wx",
    flush: true,
  });
  await assert.rejects(
    native("POST", "/api/session/" + session + "/prompt", { id: prompt, text }, true),
    (error) => error === dropped,
  );
} else {
  const record = JSON.parse(readFileSync(retained, "utf8"));
  assert.equal(actor.metadata.uid, record.actor);
  const prefix = "/api/session/" + record.session;
  await eventually(async () => {
    const file = await native("GET", "/api/fs/read/edits?location.directory=%2Fworkspace");
    assert.equal(file, "edit\n");
    const history = JSON.parse(await native("GET", prefix + "/message?limit=8")).data;
    assert.ok(
      history.some((message) => message.type === "idle" && message.outcome === "succeeded"),
    );
    assert.deepEqual(
      history.filter((message) => message.type === "user").map(({ id, text }) => [id, text]),
      [[record.prompt, record.text]],
    );
    const calls = history
      .flatMap((message) => message.content ?? [])
      .filter((part) => part.type === "tool");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].state.metadata.exit, 0);
    assert.deepEqual(JSON.parse(await native("GET", prefix + "/inbox")).data, []);
  });
  console.log(JSON.stringify({ ...record, editCount: 1, inboxCount: 0 }));
}
