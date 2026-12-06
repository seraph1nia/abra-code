import { Effect } from "effect";
import { AbsolutePath, Executable } from "@abracode/contracts/identities";
import { ProcessRunner } from "../../src/process.ts";
import type { Declaration } from "./corpus.ts";
import { join } from "node:path";
import { mkdir } from "node:fs/promises";

export interface ResourceReceipt {
  kind: string;
  identity: string;
  released: boolean;
}
export interface CommandReceipt {
  argv: readonly string[];
  duration_ms: number;
  result: "pass" | "fail";
  owner: "scoped ProcessRunner";
}
export class TrialContext {
  readonly resources: ResourceReceipt[] = [];
  readonly commands: CommandReceipt[] = [];
  private readonly finalizers: Array<() => Promise<void>> = [];
  constructor(
    readonly root: string,
    readonly signal: AbortSignal,
    readonly limits: Declaration["limits"],
  ) {}

  own(kind: string, identity: string, close: () => void | Promise<void>) {
    const receipt = { kind, identity, released: false };
    this.resources.push(receipt);
    this.finalizers.push(async () => {
      await close();
      receipt.released = true;
    });
  }
  async close() {
    const errors: unknown[] = [];
    for (const close of this.finalizers.splice(0).reverse()) {
      try {
        await close();
      } catch (error) {
        errors.push(error);
      }
    }
    return errors.length === 0;
  }
  async command(argv: readonly string[], cwd = this.root, deadlineMs = this.limits.command_ms) {
    this.signal.throwIfAborted();
    const account = join(this.root, "account");
    await mkdir(account, { recursive: true, mode: 0o700 });
    const env: NodeJS.ProcessEnv = Object.fromEntries(
      Object.keys(process.env).map((name) => [name, undefined]),
    );
    Object.assign(env, {
      PATH: process.env.PATH,
      HOME: account,
      XDG_DATA_HOME: join(account, "data"),
      XDG_CONFIG_HOME: join(account, "config"),
      XDG_STATE_HOME: join(account, "state"),
      XDG_CACHE_HOME: join(account, "cache"),
      LANG: "C.UTF-8",
      TZ: "UTC",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_TERMINAL_PROMPT: "0",
      GIT_AUTHOR_NAME: "Abra Evaluation",
      GIT_AUTHOR_EMAIL: "evaluation@example.invalid",
      GIT_COMMITTER_NAME: "Abra Evaluation",
      GIT_COMMITTER_EMAIL: "evaluation@example.invalid",
      GIT_AUTHOR_DATE: "2026-01-01T00:00:00Z",
      GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z",
    });
    const start = performance.now();
    const receipt: CommandReceipt = {
      argv,
      duration_ms: 0,
      result: "fail",
      owner: "scoped ProcessRunner",
    };
    this.commands.push(receipt);
    try {
      const output = await Effect.runPromise(
        new ProcessRunner().run(
          Executable.make(argv[0]!),
          argv.slice(1),
          AbsolutePath.make(cwd),
          env,
          {
            deadline_ms: Math.min(deadlineMs, this.limits.command_ms),
            max_output_bytes: Math.floor(this.limits.command_output_bytes / 2),
          },
        ),
        { signal: this.signal },
      );
      receipt.result = "pass";
      return output;
    } finally {
      receipt.duration_ms = performance.now() - start;
    }
  }
}
