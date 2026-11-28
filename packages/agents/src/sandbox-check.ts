import { spawn } from "node:child_process";
import { Schema } from "effect";
import { canonicalJson } from "@abracode/contracts/canonical-json";
import { Commit } from "@abracode/contracts/identities";
import { CommandArgs, Count, Positive } from "@abracode/contracts/primitives";
import { WorkerAssignment } from "@abracode/contracts/workflow/worker-report";
import type { Plugin } from "@opencode/plugin";
import { git } from "./sandbox-git.ts";
import type { WorkerMailbox } from "./worker-mailbox.ts";

const Check = Schema.Struct({
  assignment: WorkerAssignment,
  head: Commit,
  index: Count,
  argv: CommandArgs,
  deadline_ms: Positive,
  max_output_bytes: Schema.optional(Positive),
  env: Schema.optional(Schema.Record(Schema.String, Schema.String)),
});
export async function executeVerifierCommand(
  cwd: string,
  c: Pick<typeof Check.Type, "argv" | "head" | "env" | "deadline_ms" | "max_output_bytes">,
) {
  if (
    (await git(cwd, "rev-parse", "HEAD")) !== c.head ||
    (await git(cwd, "status", "--porcelain=v1"))
  )
    throw Error("Verifier checkout differs from candidate");
  const result = await new Promise<{
    exit: number;
    output: string;
    timed_out: boolean;
    overflow: boolean;
  }>((resolve, reject) => {
    const child = spawn(c.argv[0], c.argv.slice(1), {
      cwd,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { PATH: process.env.PATH, HOME: process.env.HOME, LANG: "C.UTF-8", ...c.env },
    });
    let bytes = 0,
      tail = Buffer.alloc(0),
      timed_out = false,
      overflow = false;
    function kill() {
      if (child.pid)
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "ESRCH") throw e;
        }
    }
    const timer = setTimeout(() => {
      timed_out = true;
      kill();
    }, c.deadline_ms);
    function drain(chunk: Buffer) {
      bytes += chunk.length;
      tail = Buffer.concat([tail, chunk]).subarray(-8192);
      if (bytes > (c.max_output_bytes ?? 8 * 1024 * 1024)) {
        overflow = true;
        kill();
      }
    }
    child.stdout.on("data", drain);
    child.stderr.on("data", drain);
    child.once("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      kill();
      resolve({ exit: code ?? -1, output: tail.toString(), timed_out, overflow });
    });
  });
  const mutated =
    (await git(cwd, "rev-parse", "HEAD")) !== c.head ||
    !!(await git(cwd, "status", "--porcelain=v1"));
  return { ...result, mutated };
}
export function verifierChecks(ctx: Plugin.Context, mailbox: WorkerMailbox) {
  // Set intent before spawn. A process restart exposes the unresolved command instead of replaying it.
  const live = new Set<string>();
  return async (raw: unknown) => {
    const check = Schema.decodeUnknownSync(Check, { onExcessProperty: "error" })(raw);
    await mailbox.assertBound(check.assignment);
    const key = "verify/" + check.index;
    const previous = await ctx.storage.get(key);
    if (previous !== undefined) {
      const retained = Schema.decodeUnknownSync(
        Schema.Struct({ request: Schema.String, result: Schema.optional(Schema.Json) }),
      )(previous);
      if (retained.request !== canonicalJson(check)) throw Error("Verifier command ID reused");
      return {
        state: retained.result !== undefined ? "complete" : live.has(key) ? "running" : "uncertain",
        result: retained.result ?? null,
      };
    }
    if (live.has(key)) return { state: "running", result: null };
    live.add(key);
    const request = canonicalJson(check);
    try {
      await ctx.storage.set(key, { request });
    } catch (e) {
      live.delete(key);
      throw e;
    }
    void executeVerifierCommand(ctx.location.directory, check)
      .catch(() => ({
        exit: -1,
        output: "Verifier process failed",
        timed_out: false,
        overflow: false,
        mutated: false,
      }))
      .then((result) => ctx.storage.set(key, { request, result }))
      .catch(() => {})
      .finally(() => live.delete(key));
    return { state: "running", result: null };
  };
}
