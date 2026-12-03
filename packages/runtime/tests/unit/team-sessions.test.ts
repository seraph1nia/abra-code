import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test, vi } from "vite-plus/test";
import { TeamSessions, sessionLifetime } from "../../src/web/team-sessions.ts";

const identity = {
  issuer: "https://issuer.test",
  subject: "alice",
  name: "Alice",
  groups: ["team"],
};

test("session and preview capabilities expire on the supplied clock and corrupt identity revokes grants", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "abra-session-clock-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  let now = 1_000_000;
  const sessions = new TeamSessions(root, () => now);
  t.onTestFinished(() => sessions.close());
  const token = sessions.issue(identity);
  const session = sessions.lookup(token)!;
  assert.equal(session.expires, now + sessionLifetime);
  assert.deepEqual(session.identity, identity);
  const expired = sessions.ticket(session.digest, "preview.test", "http://web.test");
  now += 30_000;
  assert.equal(sessions.redeem(expired, "preview.test", "http://web.test"), undefined);
  const ticket = sessions.ticket(session.digest, "preview.test", "http://web.test");
  assert.equal(sessions.redeem(ticket, "other.test", "http://web.test"), undefined);
  const viewer = sessions.redeem(ticket, "preview.test", "http://web.test")!;
  assert.ok(viewer);
  assert.equal(sessions.redeem(ticket, "preview.test", "http://web.test"), undefined);
  assert.equal(sessions.viewer(viewer, "preview.test")?.session, session.digest);
  now = session.expires;
  assert.equal(sessions.lookup(token), undefined);
  assert.equal(sessions.viewer(viewer, "preview.test"), undefined);

  for (const corrupt of [
    "{",
    JSON.stringify({ ...identity, groups: "team" }),
    JSON.stringify({ ...identity, subject: "" }),
  ]) {
    const token = sessions.issue(identity);
    const session = sessions.lookup(token)!;
    const ticket = sessions.ticket(session.digest, "preview.test", "http://web.test");
    const viewer = sessions.redeem(ticket, "preview.test", "http://web.test")!;
    sessions.db
      .prepare("UPDATE sessions SET identity = ? WHERE digest = ?")
      .run(corrupt, session.digest);
    assert.equal(sessions.lookup(token), undefined);
    assert.equal(sessions.viewer(viewer, "preview.test"), undefined);
  }
});

test("session initialization failure closes its opened database before retry", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "abra-session-start-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const close = vi.spyOn(DatabaseSync.prototype, "close");
  const init = vi.spyOn(DatabaseSync.prototype, "exec").mockImplementationOnce(() => {
    throw Error("init");
  });
  try {
    assert.throws(() => new TeamSessions(root), /init/);
    assert.equal(close.mock.calls.length, 1);
  } finally {
    init.mockRestore();
    close.mockRestore();
  }
  const sessions = new TeamSessions(root);
  try {
    assert.ok(sessions.lookup(sessions.issue(identity)));
  } finally {
    sessions.close();
  }
});
