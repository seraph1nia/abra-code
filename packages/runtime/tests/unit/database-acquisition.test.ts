import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { Effect, Exit, Scope } from "effect";
import { test, vi } from "vite-plus/test";
import { openWorkDatabase } from "../../src/work/sqlite.ts";
import { openReceiptDb } from "../../src/memory/service.ts";

test("failed work initialization releases before the caller's still-open scope and retries cleanly", async () => {
  const scope = Scope.makeUnsafe();
  const close = vi.spyOn(DatabaseSync.prototype, "close");
  const init = vi.spyOn(DatabaseSync.prototype, "exec").mockImplementationOnce(() => {
    throw Error("init");
  });
  try {
    await assert.rejects(
      Effect.runPromise(openWorkDatabase(":memory:").pipe(Scope.provide(scope))),
      /init/,
    );
    assert.equal(close.mock.calls.length, 1);
    await Effect.runPromise(Scope.close(scope, Exit.void));
    assert.equal(close.mock.calls.length, 1);
    init.mockRestore();
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const { db } = yield* openWorkDatabase(":memory:");
          assert.equal(db.prepare("SELECT count(*) AS count FROM issues").get()?.count, 0);
        }),
      ),
    );
  } finally {
    init.mockRestore();
    close.mockRestore();
    await Effect.runPromise(Scope.close(scope, Exit.void));
  }
});

test("failed memory receipt initialization releases its handle and preserves retry", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "abra-memory-db-"));
  t.onTestFinished(() => rm(root, { force: true, recursive: true }));
  await mkdir(join(root, "receipts"));
  const close = vi.spyOn(DatabaseSync.prototype, "close");
  const init = vi.spyOn(DatabaseSync.prototype, "exec").mockImplementationOnce(() => {
    throw Error("init");
  });
  try {
    assert.throws(() => openReceiptDb(root), /init/);
    assert.equal(close.mock.calls.length, 1);
  } finally {
    init.mockRestore();
    close.mockRestore();
  }
  const db = openReceiptDb(root);
  try {
    assert.equal(db.prepare("SELECT count(*) AS count FROM publications").get()?.count, 0);
  } finally {
    db.close();
  }
});
