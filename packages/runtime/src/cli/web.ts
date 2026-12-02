import { join } from "node:path";
import { OPENCODE_VERSION } from "../opencode/client.ts";
import { Service } from "@opencode/client/effect/service";
import { teamInstallation } from "../web/team-installation.ts";
import { Config, Console, Effect, FileSystem, Option } from "effect";
import { ChildProcess } from "effect/process";
import { resolveInstallationHome, runtimePaths } from "../config/identity.ts";
import { CrewError } from "../domain.ts";
import { bootstrapService } from "../opencode/bootstrap.ts";
import { NativeWebBackend } from "../web/backend.ts";
import { workspaceServer } from "../web/server.ts";

export interface WebOptions {
  readonly port: number;
  readonly open: boolean;
}

const browserOpener = (): string | undefined =>
  process.platform === "darwin" ? "open" : process.platform === "linux" ? "xdg-open" : undefined;

export const runWeb = (options: WebOptions) =>
  Effect.gen(function* () {
    if (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535)
      return yield* new CrewError("WEB_ARGUMENTS", "Port must be between 1 and 65535.");
    const fs = yield* FileSystem.FileSystem;
    const teamFile = yield* Config.option(Config.String("ABRACODE_TEAM_CONFIG"));
    return yield* Effect.scoped(
      Effect.gen(function* () {
        const web = Option.isSome(teamFile)
          ? yield* teamInstallation(
              teamFile.value,
              yield* Config.String("ABRACODE_OIDC_CLIENT_SECRET").pipe(Config.withDefault("")),
              options.port,
            ).pipe(Effect.flatMap((teams) => workspaceServer({ port: options.port, teams })))
          : yield* Effect.gen(function* () {
              if (yield* fs.exists(join(yield* resolveInstallationHome, ".abracode/team-web")))
                return yield* new CrewError(
                  "TEAM_CONFIG",
                  "Set ABRACODE_TEAM_CONFIG to open a team controller",
                );
              const { home, supervisor } = yield* bootstrapService;
              const backend = new NativeWebBackend(
                home,
                supervisor.id,
                Service.discover({
                  file: runtimePaths(home).service,
                  version: OPENCODE_VERSION,
                }).pipe(Effect.provideService(FileSystem.FileSystem, fs)),
              );
              return yield* workspaceServer({ port: options.port, backend });
            });
        yield* Console.log(
          `Abra web: ${web.url}\nKeep this terminal open. Ctrl+C stops the frontend; the AbraCode service keeps running.`,
        );
        if (options.open) {
          const opener = browserOpener();
          if (opener) {
            yield* Effect.scoped(
              Effect.gen(function* () {
                const child = yield* ChildProcess.make(opener, [web.url], {
                  cwd: process.cwd(),
                  detached: false,
                  stdin: "ignore",
                  stdout: "ignore",
                  stderr: "ignore",
                });
                const code = yield* child.exitCode;
                if (Number(code) !== 0)
                  return yield* new CrewError("WEB_OPEN", "Browser opener unavailable");
              }),
            ).pipe(
              Effect.timeoutOrElse({
                duration: "5 seconds",
                orElse: () =>
                  Effect.fail(new CrewError("WEB_OPEN", "Browser opener still running")),
              }),
              Effect.catch(() =>
                Console.log("If no browser window appeared, open the Abra web URL above."),
              ),
            );
          } else {
            yield* Console.log("If no browser window appeared, open the Abra web URL above.");
          }
        }
        return yield* Effect.never;
      }),
    );
  });
