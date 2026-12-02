import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { open, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { privateJson } from "@abracode/runtime/ax-operator";
import { acceptanceRepo } from "./acceptance-evidence.ts";
import {
  acceptanceMarker,
  acceptanceCommand,
  stopOwnedProcesses,
  type ProcessCleanup,
} from "./process-cleanup.ts";

export class AcceptanceCommands {
  readonly children: ChildProcess[] = [];
  private steps = 0;
  cleaning = false;
  constructor(
    readonly evidence: string,
    readonly marker: string,
    readonly native: ProcessCleanup,
    readonly env: NodeJS.ProcessEnv,
    readonly signal: AbortSignal,
  ) {}

  async command(
    name: string,
    argv: string[],
    options: { timeout?: number; background?: boolean; env?: NodeJS.ProcessEnv; cwd?: string } = {},
  ) {
    if (!this.cleaning) this.signal.throwIfAborted();
    const directory = join(
      this.evidence,
      "steps",
      String(this.steps++).padStart(2, "0") + "-" + name,
    );
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const timeout = options.timeout ?? 600;
    await privateJson(join(directory, "command.json"), {
      argv,
      cwd: options.cwd ?? acceptanceRepo,
      timeout_seconds: timeout,
    });
    console.log(name + " …");
    const token = randomUUID();
    const log = await open(join(directory, "run.log"), "wx", 0o600);
    let child: ChildProcess;
    let exit!: Promise<{
      code: number | null;
      signal: NodeJS.Signals | null;
      spawn_error?: boolean;
    }>;
    try {
      child = spawn(argv[0], argv.slice(1), {
        cwd: options.cwd ?? acceptanceRepo,
        env: {
          ...(options.env ?? this.env),
          [acceptanceMarker]: this.marker,
          [acceptanceCommand]: token,
        },
        stdio: ["ignore", log.fd, log.fd],
      });
      exit = new Promise((resolve) => {
        child.once("exit", (code, signal) => resolve({ code, signal }));
        child.once("error", () => resolve({ code: null, signal: null, spawn_error: true }));
      });
    } finally {
      await log.close();
    }
    this.children.push(child);
    const started = performance.now();
    if (options.background) return { child, log: join(directory, "run.log"), exit };
    let timer: ReturnType<typeof setTimeout> | undefined;
    let abort: (() => void) | undefined;
    const interrupted = new Promise<"timeout" | "interrupted">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), timeout * 1000);
      if (!this.cleaning) {
        abort = () => resolve("interrupted");
        this.signal.addEventListener("abort", abort, { once: true });
        if (this.signal.aborted) abort();
      }
    });
    let outcome: Awaited<typeof exit> | "timeout" | "interrupted";
    try {
      outcome = await Promise.race([exit, interrupted]);
      if (typeof outcome === "string") {
        const live = await stopOwnedProcesses(this.marker, this.native, { command: token });
        if (live.length)
          throw Error("Acceptance command cleanup is incomplete; preserve private state");
        await exit;
      }
      const status = await exit;
      await privateJson(join(directory, "result.json"), {
        exit_code: status.code,
        signal: status.signal,
        spawn_error: !!status.spawn_error,
        timed_out: outcome === "timeout",
        interrupted: outcome === "interrupted",
        seconds: (performance.now() - started) / 1000,
      });
      if (outcome === "interrupted") throw Error("Native acceptance interrupted by signal");
      if (outcome === "timeout" || status.code !== 0 || status.spawn_error) {
        const live = await stopOwnedProcesses(this.marker, this.native, { command: token });
        if (live.length) throw Error(name + " failed; owned descendants remain live");
        throw Error(name + " failed; see " + join(directory, "run.log"));
      }
      return { output: await readFile(join(directory, "run.log"), "utf8") };
    } catch (error) {
      // Even ownership/cleanup failures retain bounded evidence without command output.
      await privateJson(join(directory, "failure.json"), {
        command_failed: true,
        cleanup_must_be_confirmed: true,
      });
      throw error;
    } finally {
      clearTimeout(timer);
      if (abort) this.signal.removeEventListener("abort", abort);
    }
  }
  async run(
    name: string,
    argv: string[],
    options: { timeout?: number; env?: NodeJS.ProcessEnv; cwd?: string } = {},
  ) {
    const result = await this.command(name, argv, options);
    if (typeof result.output !== "string") throw Error("Expected foreground acceptance command");
    return result.output;
  }
}
