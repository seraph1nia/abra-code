import assert from "node:assert/strict";
import { test, vi } from "vite-plus/test";
import { Commit, AbsolutePath } from "@abracode/contracts/identities";
import { executeVerifierCommand, verifierChecks } from "../../src/sandbox-check.ts";
import { temporaryGit, git } from "../../src/sandbox-git.ts";
import { WorkerMailbox } from "../../src/worker-mailbox.ts";
import type { Schema } from "effect";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

test("verifier owner shutdown waits for its process group and retains an uncertain intent", async () => {
  await temporaryGit(async (evidence) =>
    temporaryGit(async (root) => {
      await git(root, "init", "-q");
      await git(
        root,
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@localhost",
        "commit",
        "--allow-empty",
        "-qm",
        "Candidate",
      );
      const head = Commit.make(await git(root, "rev-parse", "HEAD"));
      const values = new Map<string, Schema.Json>();
      const storage = {
        get: async (key: string) => values.get(key),
        set: async (key: string, value: Schema.Json) => {
          values.set(key, value);
        },
        remove: async (key: string) => {
          values.delete(key);
        },
        scan: async ({ prefix }: { prefix: string }) => ({
          entries: [...values]
            .filter(([key]) => key.startsWith(prefix))
            .map(([key, value]) => ({ key, value })),
        }),
      };
      const mailbox = new WorkerMailbox(storage);
      const assignment = await mailbox.bind({
        browser_layout: "external-v1" as const,
        role: "apply" as const,
        actor_uid: randomUUID(),
        issue_id: "issue",
        execution_id: "execution",
        generation: 0,
        session_id: "ses_verifier",
        prompt_id: "msg_verifier",
      });
      const pidFile = join(evidence, "pid");
      const check = verifierChecks(
        { storage, location: { directory: AbsolutePath.make(root) } },
        mailbox,
      );
      const command = {
        assignment,
        head,
        index: 0,
        deadline_ms: 20_000,
        argv: [
          "node",
          "-e",
          `require('fs').writeFileSync(${JSON.stringify(pidFile)},String(process.pid));setTimeout(()=>{},20000)`,
        ],
      };
      try {
        assert.equal((await check(command)).state, "running");
        assert.equal((await check(command)).state, "running");
        await vi.waitFor(async () => assert.ok(Number(await readFile(pidFile, "utf8"))));
        const pid = Number(await readFile(pidFile, "utf8"));
        await check.close();
        assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
        const retained = values.get("verify/0");
        assert.ok(retained && typeof retained === "object" && !("result" in retained));
        await assert.rejects(check(command), /closed/);
        const restarted = verifierChecks(
          { storage, location: { directory: AbsolutePath.make(root) } },
          mailbox,
        );
        try {
          assert.equal((await restarted(command)).state, "uncertain");
        } finally {
          await restarted.close();
        }
      } finally {
        await check.close();
        await mailbox.close();
        await cleanupGroup(pidFile);
      }
    }),
  );
});

async function cleanupGroup(pidFile: string, kill = process.kill.bind(process)) {
  const pid = Number(await readFile(pidFile, "utf8").catch(() => "0"));
  if (pid)
    try {
      kill(-pid, "SIGKILL");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
}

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
    const inherited = await command(
      "require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},20000)'],{stdio:'inherit'}).unref()",
    );
    assert.equal(inherited.exit, 0);
    assert.equal(inherited.timed_out, false);
    assert.equal(
      (await command("require('fs').writeFileSync('unexpected','changed')")).mutated,
      true,
    );
    await assert.rejects(command("process.exit(0)"), /differs from candidate/);
  });
});

test("unclosed escaped pipes retain an uncertain command across restart and block other command indices", async () => {
  await temporaryGit(async (evidence) =>
    temporaryGit(async (root) => {
      await git(root, "init", "-q");
      await git(
        root,
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@localhost",
        "commit",
        "--allow-empty",
        "-qm",
        "Candidate",
      );
      const head = Commit.make(await git(root, "rev-parse", "HEAD"));
      const pidFile = join(evidence, "pid");
      const values = new Map<string, Schema.Json>();
      const storage = {
        get: async (key: string) => values.get(key),
        set: async (key: string, value: Schema.Json) => {
          values.set(key, value);
        },
        remove: async (key: string) => {
          values.delete(key);
        },
        scan: async ({ prefix }: { prefix: string }) => ({
          entries: [...values]
            .filter(([key]) => key.startsWith(prefix))
            .map(([key, value]) => ({ key, value })),
        }),
      };
      const mailbox = new WorkerMailbox(storage);
      const assignment = await mailbox.bind({
        browser_layout: "external-v1" as const,
        role: "apply" as const,
        actor_uid: randomUUID(),
        issue_id: "issue",
        execution_id: "execution",
        generation: 0,
        session_id: "ses_verifier",
        prompt_id: "msg_verifier",
      });
      const ctx = { storage, location: { directory: root } };
      const command = {
        assignment,
        head,
        index: 0,
        deadline_ms: 5000,
        argv: [
          "node",
          "-e",
          `const child=require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},20000)'],{detached:true,stdio:'inherit'});require('fs').writeFileSync(${JSON.stringify(pidFile)},String(child.pid));child.unref()`,
        ],
      };
      try {
        const check = verifierChecks(ctx as never, mailbox);
        assert.equal((await check(command)).state, "running");
        await vi.waitFor(async () => assert.equal((await check(command)).state, "uncertain"), {
          timeout: 3000,
        });
        const original = values.get("verify/0");
        assert.equal(original && typeof original === "object" && "result" in original, false);
        const restarted = verifierChecks(ctx as never, new WorkerMailbox(storage));
        assert.equal((await restarted(command)).state, "uncertain");
        assert.equal((await restarted({ ...command, index: 1 })).state, "uncertain");
        assert.equal(values.has("verify/1"), false);
        assert.deepEqual(values.get("verify/0"), original);
        await assert.rejects(
          restarted({ ...command, argv: ["node", "-e", "process.exit(0)"] }),
          /ID reused/,
        );
      } finally {
        await cleanupGroup(pidFile);
      }
    }),
  );
});

test("failed group termination remains uncertain and does not invent mutation evidence", async () => {
  await temporaryGit(async (evidence) =>
    temporaryGit(async (root) => {
      await git(root, "init", "-q");
      await git(
        root,
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@localhost",
        "commit",
        "--allow-empty",
        "-qm",
        "Candidate",
      );
      const head = Commit.make(await git(root, "rev-parse", "HEAD"));
      const pidFile = join(evidence, "pid");
      const kill = process.kill.bind(process);
      const spy = vi.spyOn(process, "kill").mockImplementation((pid, signal) => {
        if (pid < 0 && signal === "SIGKILL")
          throw Object.assign(Error("Denied"), { code: "EPERM" });
        return kill(pid, signal);
      });
      try {
        await assert.rejects(
          executeVerifierCommand(root, {
            head,
            deadline_ms: 200,
            argv: [
              "node",
              "-e",
              `require('fs').writeFileSync(${JSON.stringify(pidFile)},String(process.pid));setTimeout(()=>{},20000)`,
            ],
          }),
          /termination is uncertain/,
        );
      } finally {
        spy.mockRestore();
        await cleanupGroup(pidFile, kill);
      }
    }),
  );
});

test("terminated orphan zombies cannot keep a verifier group alive in its Linux PID namespace", async () => {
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
      "-qm",
      "Candidate",
    );
    const head = Commit.make(await git(root, "rev-parse", "HEAD"));
    const module = new URL("../../src/sandbox-check.ts", import.meta.url).href;
    const script = `const {executeVerifierCommand}=await import(${JSON.stringify(module)});
      const result=await executeVerifierCommand(${JSON.stringify(root)},${JSON.stringify({ head, deadline_ms: 5000, argv: ["node", "-e", "require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},20000)'],{stdio:'inherit'}).unref()"] })});
      process.stdout.write(JSON.stringify(result));`;
    const { stdout } = await promisify(execFile)(
      "unshare",
      [
        "-Urpf",
        "--mount-proc",
        process.execPath,
        "--import",
        import.meta.resolve("tsx"),
        "--input-type=module",
        "-e",
        script,
      ],
      { timeout: 10000 },
    );
    const result = JSON.parse(stdout);
    assert.equal(result.exit, 0);
    assert.equal(result.timed_out, false);
  });
});
