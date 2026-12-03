import assert from "node:assert/strict";
import { test, vi } from "vite-plus/test";
import { groupStopped } from "@abracode/agents/process-group";
import * as processGroup from "@abracode/agents/process-group";
import { privateCommand, IssuerCleanupUncertain } from "../../src/sandbox/private-command.ts";
import { privateIssuer } from "../helpers/private-issuer.ts";

for (const mode of ["direct", "descendant"]) {
  for (const ending of ["cancellation", "timeout"]) {
    test(`${ending} confirms private issuer ${mode} termination before settlement`, async (t) => {
      const fixture = await privateIssuer(t, mode, ending === "timeout" ? 1000 : 15000);
      const pending = fixture.run();
      const { group } = await fixture.started();
      if (ending === "cancellation") fixture.owner.abort();
      await assert.rejects(pending, { code: "issuer_unavailable" });
      assert.equal(await groupStopped(group), true);
      // A pipe-inheriting descendant was live even after its original leader exited.
    });
  }
}

test("private stdin, binary output, per-stream overflow and failures keep private bytes out of diagnostics", async () => {
  const input = Buffer.from([0, 255, 254, 128, 42]);
  assert.deepEqual(
    await privateCommand([process.execPath, "-e", "process.stdin.pipe(process.stdout)"], input),
    input,
  );
  for (const stream of ["stdout", "stderr"]) {
    await assert.rejects(
      privateCommand(
        [
          process.execPath,
          "-e",
          `process.${stream}.write('private-response'.repeat(10000));setInterval(()=>{},1000)`,
        ],
        "private-input",
        15000,
        1024,
      ),
      (error: Error) => {
        assert.equal(error.message, "issuer_unavailable");
        assert.ok(!JSON.stringify(error).includes("private-"));
        return true;
      },
    );
  }
  await assert.rejects(privateCommand(["/absent/private-issuer", "private-argument"]), {
    message: "issuer_unavailable",
  });
  await assert.rejects(
    privateCommand([
      process.execPath,
      "-e",
      "process.stderr.write('private-response');process.exit(1)",
    ]),
    { message: "issuer_unavailable" },
  );
});

test(
  "unconfirmed group cleanup exposes safe uncertainty and continues owning confirmation",
  { timeout: 10000 },
  async (t) => {
    const probe = vi.spyOn(processGroup, "groupStopped").mockResolvedValue(false);
    t.onTestFinished(() => probe.mockRestore());
    let stopped: Promise<void> | undefined;
    try {
      await assert.rejects(privateCommand([process.execPath, "-e", "process.exit(0)"]), (error) => {
        assert.ok(error instanceof IssuerCleanupUncertain);
        assert.equal(error.message, "issuer_cleanup_uncertain");
        stopped = error.stopped;
        return true;
      });
    } finally {
      probe.mockRestore();
      await stopped;
    }
  },
);
