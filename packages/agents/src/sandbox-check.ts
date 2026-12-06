import { spawn } from "node:child_process";
import { Effect, Exit, Schema, Scope } from "effect";
import { canonicalJson } from "@abracode/contracts/canonical-json";
import { CommandRequest as Check } from "@abracode/contracts/workflow/worker-channel";
import type { Plugin } from "@opencode/plugin";
import { git } from "./sandbox-git.ts";
import type { WorkerMailbox } from "./worker-mailbox.ts";
import { groupStopped } from "./process-group.ts";

export async function executeVerifierCommand(
  cwd: string,
  c: Pick<typeof Check.Type, "argv" | "head" | "env" | "deadline_ms" | "max_output_bytes">,
  signal?: AbortSignal,
) {
  if (
    (await git(cwd, "rev-parse", "HEAD")) !== c.head ||
    (await git(cwd, "status", "--porcelain=v1"))
  )
    throw Error("Verifier checkout differs from candidate");
  signal?.throwIfAborted();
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
    let closed = false,
      exited = false,
      exit = -1,
      settled = false;
    let cleanupTimer: ReturnType<typeof setTimeout> | undefined;
    let poll: ReturnType<typeof setInterval> | undefined;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(cleanupTimer);
      clearInterval(poll);
      signal?.removeEventListener("abort", stop);
      child.stdout.destroy();
      child.stderr.destroy();
      if (error || signal?.aborted)
        reject(error ?? Error("Verifier command interrupted; retained intent is uncertain"));
      else resolve({ exit, output: tail.toString(), timed_out, overflow });
    };
    let confirming = false;
    async function confirm() {
      if (confirming || settled || !exited || !closed) return;
      confirming = true;
      try {
        if (!child.pid || (await groupStopped(child.pid))) finish();
      } catch {
        finish(Error("Verifier process cleanup is uncertain"));
      } finally {
        confirming = false;
      }
    }
    function stop() {
      if (settled) return;
      if (!cleanupTimer) {
        cleanupTimer = setTimeout(
          () => finish(Error("Verifier process cleanup or pipe closure is uncertain")),
          1000,
        );
        poll = setInterval(() => void confirm(), 25);
      }
      try {
        if (child.pid) process.kill(-child.pid, "SIGKILL");
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ESRCH")
          finish(Error("Verifier process-group termination is uncertain"));
      }
      void confirm();
    }
    const timer = setTimeout(() => {
      timed_out = true;
      stop();
    }, c.deadline_ms);
    function drain(chunk: Buffer) {
      bytes += chunk.length;
      tail = Buffer.concat([tail, chunk]).subarray(-8192);
      if (bytes > (c.max_output_bytes ?? 8 * 1024 * 1024)) {
        overflow = true;
        stop();
      }
    }
    signal?.addEventListener("abort", stop, { once: true });
    if (signal?.aborted) stop();
    child.stdout.on("data", drain);
    child.stderr.on("data", drain);
    child.once("error", (e) => finish(e));
    child.once("exit", (code) => {
      exited = true;
      exit = code ?? -1;
      clearTimeout(timer);
      stop();
    });
    child.once("close", () => {
      closed = true;
      void confirm();
    });
  });
  const mutated =
    (await git(cwd, "rev-parse", "HEAD")) !== c.head ||
    !!(await git(cwd, "status", "--porcelain=v1"));
  return { ...result, mutated };
}
export function verifierChecks(
  ctx: Pick<Plugin.Context, "storage"> & {
    location: Pick<Plugin.Context["location"], "directory">;
  },
  mailbox: WorkerMailbox,
) {
  return retainedCommandChecks(
    ctx,
    Schema.decodeUnknownSync(Check, { onExcessProperty: "error" }),
    (check) => mailbox.assertBound(check.assignment),
    "verify/",
  );
}

/** Shared process/result lifetime; callers supply their own immutable ownership contract. */
export function retainedCommandChecks<
  C extends Pick<typeof Check.Type, "argv" | "head" | "index" | "deadline_ms" | "max_output_bytes">,
>(
  ctx: Pick<Plugin.Context, "storage"> & {
    location: Pick<Plugin.Context["location"], "directory">;
  },
  decode: (raw: unknown) => C,
  assertBound: (check: C) => Promise<void>,
  prefix: string,
) {
  // Set intent before spawn. A process restart exposes the unresolved command instead of replaying it.
  const scope = Scope.makeUnsafe();
  let closed = false;
  const live = new Set<string>();
  let writes = Promise.resolve();
  const serialize = <A>(write: () => Promise<A>) => {
    const next = writes.then(write);
    writes = next.then(
      () => {},
      () => {},
    );
    return next;
  };
  const checkCommand = (raw: unknown) =>
    serialize(async () => {
      if (closed) throw Error("Verifier owner is closed");
      const check = decode(raw);
      await assertBound(check);
      const key = prefix + check.index;
      const previous = await ctx.storage.get(key);
      if (previous !== undefined) {
        const retained = Schema.decodeUnknownSync(
          Schema.Struct({ request: Schema.String, result: Schema.optional(Schema.Json) }),
        )(previous);
        if (retained.request !== canonicalJson(check)) throw Error("Verifier command ID reused");
        return {
          state:
            retained.result !== undefined ? "complete" : live.has(key) ? "running" : "uncertain",
          result: retained.result ?? null,
        };
      }
      // A different index cannot bypass an unresolved command, including after restart.
      let after: string | undefined;
      do {
        const page = await ctx.storage.scan({ prefix, after, limit: 100 });
        if (
          page.entries.some(
            ({ value }) => !Schema.is(Schema.Struct({ result: Schema.Json }))(value),
          )
        )
          return { state: "uncertain", result: null };
        after = page.next;
      } while (after);
      live.add(key);
      const request = canonicalJson(check);
      try {
        await ctx.storage.set(key, { request });
      } catch (e) {
        live.delete(key);
        throw e;
      }
      const command = Effect.callback<Awaited<ReturnType<typeof executeVerifierCommand>>, Error>(
        (resume) => {
          const controller = new AbortController();
          const running = executeVerifierCommand(
            ctx.location.directory,
            check,
            controller.signal,
          ).then(
            (result) => resume(Effect.succeed(result)),
            () => resume(Effect.fail(Error("Verifier command or cleanup is uncertain"))),
          );
          return Effect.promise(async () => {
            controller.abort();
            await running;
          });
        },
      ).pipe(
        Effect.flatMap((result) =>
          Effect.promise(() => ctx.storage.set(key, { request, result })).pipe(
            Effect.uninterruptible,
          ),
        ),
        Effect.ignore,
        Effect.ensuring(Effect.sync(() => live.delete(key))),
      );
      await Effect.runPromise(Effect.forkIn(command, scope));
      return { state: "running", result: null };
    });
  return Object.assign(checkCommand, {
    close: () => {
      closed = true;
      return serialize(() => Effect.runPromise(Scope.close(scope, Exit.void)));
    },
  });
}
