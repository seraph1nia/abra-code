import { groupStopped } from "@abracode/agents/process-group";
import { Effect, Stream } from "effect";
import { ChildProcess } from "effect/process";
import { setTimeout as delay } from "node:timers/promises";
import { processDriver } from "../platform.ts";

export class CredentialError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/** Ownership continues through this promise even when bounded diagnostics are available. */
export class IssuerCleanupUncertain extends CredentialError {
  constructor(readonly stopped: Promise<void>) {
    super("issuer_cleanup_uncertain");
  }
}

/** Keep private stdin and bytes out of native error messages, spans and command diagnostics. */
export async function privateCommand(
  argv: readonly string[],
  input?: Buffer | string,
  timeout = 15000,
  maxBuffer = 8 * 1024 * 1024,
  signal?: AbortSignal,
): Promise<Buffer> {
  if (signal?.aborted) throw new CredentialError("issuer_unavailable");
  const owner = new AbortController();
  let pid: number | undefined;
  let cleanupTimer: ReturnType<typeof setTimeout> | undefined;
  let uncertain!: () => void;
  const cleanupDeadline = new Promise<void>((resolve) => {
    uncertain = resolve;
  });
  function stop() {
    cleanupTimer ??= setTimeout(uncertain, 5000);
    owner.abort();
  }
  signal?.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(stop, timeout);
  const effect = Effect.scoped(
    Effect.gen(function* () {
      const spawner = yield* processDriver;
      const child = yield* spawner
        .spawn(
          ChildProcess.make(argv[0], argv.slice(1), {
            detached: true,
            stdin: Stream.succeed(Buffer.from(input ?? "")),
            stdout: "pipe",
            stderr: "pipe",
            killSignal: "SIGTERM",
            forceKillAfter: "1 second",
          }),
        )
        .pipe(
          Effect.tap((child) =>
            Effect.sync(() => {
              pid = child.pid;
            }),
          ),
          Effect.uninterruptible,
        );
      const collect = (stream: typeof child.stdout, retain: boolean) =>
        Effect.gen(function* () {
          const chunks: Buffer[] = [];
          let bytes = 0;
          yield* Stream.runForEach(stream, (chunk) =>
            Effect.gen(function* () {
              bytes += chunk.byteLength;
              if (bytes > maxBuffer) {
                stop();
                return yield* Effect.fail(new CredentialError("issuer_unavailable"));
              }
              if (retain) chunks.push(Buffer.from(chunk));
            }),
          );
          return Buffer.concat(chunks);
        });
      const [stdout, , code] = yield* Effect.all(
        [collect(child.stdout, true), collect(child.stderr, false), child.exitCode],
        { concurrency: "unbounded" },
      );
      if (code !== 0) return yield* Effect.fail(new CredentialError("issuer_unavailable"));
      return stdout;
    }),
  );
  const running = Effect.runPromise(effect, { signal: owner.signal }).then(
    (stdout) => ({ stdout }),
    () => ({ stdout: undefined }),
  );
  // The driver bounds escalation but does not assert that every group member stopped.
  // Retain a live cleanup owner after its scope closes until that assertion succeeds.
  const completed = running.then(async (result) => {
    if (pid) {
      for (;;) {
        try {
          if (await groupStopped(pid)) break;
          process.kill(-pid, "SIGKILL");
        } catch {
          /* An unreadable/unsignallable group is still owned. */
        }
        cleanupTimer ??= setTimeout(uncertain, 5000);
        await delay(25);
      }
    }
    return result;
  });
  try {
    const result = await Promise.race([completed, cleanupDeadline.then(() => undefined)]);
    if (!result) throw new IssuerCleanupUncertain(completed.then(() => {}));
    if (!result.stdout || owner.signal.aborted) throw new CredentialError("issuer_unavailable");
    return result.stdout;
  } finally {
    clearTimeout(timer);
    clearTimeout(cleanupTimer);
    signal?.removeEventListener("abort", stop);
  }
}
