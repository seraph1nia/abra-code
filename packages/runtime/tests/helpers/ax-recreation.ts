import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { Ax } from "../../src/sandbox/ax.ts";
import { observeLocal } from "../../src/sandbox/ax-local.ts";
import { nativeEnvironment } from "./native-environment.ts";
const [phase, path] = process.argv.slice(2);
if (!process.env.ABRACODE_ACCEPTANCE_RUN) throw Error("Disposable native acceptance required");
if (phase === "capture") {
  const environment = nativeEnvironment(),
    tasks = new Ax(environment);
  try {
    const actor = await tasks.provision(
      { fixture: "cluster-recreation", run: process.env.ABRACODE_ACCEPTANCE_RUN },
      {},
      "commands",
    );
    await tasks.resume(actor);
    await tasks.suspend(actor);
    await writeFile(path, JSON.stringify({ environment, actor }), { mode: 0o600 });
    console.log(JSON.stringify({ original_custody_captured: true }));
  } finally {
    tasks.close();
  }
} else if (phase === "refuse") {
  const bytes = await readFile(path),
    old = JSON.parse(bytes.toString()),
    tasks = new Ax(old.environment);
  try {
    await assert.rejects(
      observeLocal(old.environment),
      (error) => error instanceof Error && "code" in error && error.code === "SANDBOX_IDENTITY",
    );
    await assert.rejects(tasks.resume(old.actor));
    assert.deepEqual(await readFile(path), bytes);
    console.log(
      JSON.stringify({
        original_custody_retained: true,
        new_installation_refused: true,
        successor_adopted: false,
      }),
    );
  } finally {
    tasks.close();
  }
} else throw Error("Unknown recreation probe phase");
