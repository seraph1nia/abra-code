import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Commit } from "@abracode/contracts/identities";
import { executeVerifierCommand } from "../../src/sandbox-check.ts";
import { temporaryGit, git } from "../../src/sandbox-git.ts";

test("clean verifier preserves failure, deadline, output limits and mutation evidence", async () => {
  await temporaryGit(async (root) => {
    await git(root, "init", "-q");
    await git(
      root,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@localhost",
      "commit",
      "--allow-empty",
      "-m",
      "Candidate",
    );
    const head = Commit.make(await git(root, "rev-parse", "HEAD"));
    const command = (script: string, deadline_ms = 5000, max_output_bytes = 4096) =>
      executeVerifierCommand(root, {
        head,
        argv: ["node", "-e", script],
        deadline_ms,
        max_output_bytes,
      });
    const failed = await command("process.stderr.write('decimal failure');process.exit(3)");
    assert.equal(failed.exit, 3);
    assert.equal(failed.output, "decimal failure");
    assert.equal((await command("setTimeout(()=>{},20000)", 60)).timed_out, true);
    assert.equal((await command("process.stdout.write('x'.repeat(128))", 5000, 64)).overflow, true);
    assert.equal(
      (await command("require('fs').writeFileSync('unexpected','changed')")).mutated,
      true,
    );
    await assert.rejects(command("process.exit(0)"), /differs from candidate/);
  });
});
