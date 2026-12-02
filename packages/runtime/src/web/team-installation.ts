import { resolveConfig } from "../config/load.ts";
import { readDevNotebook } from "../config/memos.ts";
import { dirname, join, resolve, sep } from "node:path";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { z } from "zod";
import { Effect, FileSystem } from "effect";
import { Service } from "@opencode/client/effect/service";
import { AbsolutePath } from "@abracode/contracts/identities";
import { OPENCODE_VERSION, makeClient } from "../opencode/client.ts";
import { findSupervisor } from "../opencode/supervisor.ts";
import { runtimePaths } from "../config/identity.ts";
import { CrewError } from "../domain.ts";
import { webGateway } from "./protocol.ts";
import { TeamAccess, type TeamWorkspace } from "./team-access.ts";
import { BrowserLogin, callbackPath, discoverIssuer } from "./team-auth.ts";
import { TeamSessions } from "./team-sessions.ts";
import { NativeWebBackend } from "./backend.ts";

const word = z.string().trim().min(1);
const configSchema = z
  .object({
    issuer: word,
    clientId: word,
    teams: z.array(z.object({ name: word, group: word, home: word }).strict()).length(2),
  })
  .strict();
export function readTeamInstallation(file: string) {
  const config = configSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  const teams = config.teams.map((t) => {
    const home = AbsolutePath.make(realpathSync(resolve(dirname(file), t.home)));
    const directory = join(home, ".abracode/team-web");
    const service = runtimePaths(home).service;
    for (const path of [directory, service]) {
      if (realpathSync(path) !== path || (statSync(path).nlink > 1 && statSync(path).isFile()))
        throw Error("Aliased team storage");
    }
    if (statSync(directory).mode & 0o077) throw Error("Team web storage must be private");
    const registration = z
      .object({ id: word, url: word, password: word, pid: z.number().int().positive() })
      .parse(JSON.parse(readFileSync(service, "utf8")));
    if (!/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(registration.url))
      throw Error("Expected a private loopback service");
    return { ...t, home, directory, service, registration };
  });
  const [a, b] = teams;
  if (
    !a ||
    !b ||
    a.home === b.home ||
    a.home.startsWith(b.home + sep) ||
    b.home.startsWith(a.home + sep) ||
    a.name === b.name ||
    a.group === b.group ||
    a.registration.id === b.registration.id ||
    a.registration.url === b.registration.url ||
    a.registration.pid === b.registration.pid
  )
    throw Error("Expected independent teams, groups, controller homes and native services");
  return { ...config, teams };
}

export const teamInstallation = (file: string, clientSecret: string, port: number) =>
  Effect.gen(function* () {
    const cfg = yield* Effect.try({
      try: () => readTeamInstallation(file),
      catch: () =>
        new CrewError(
          "TEAM_CONFIG",
          "Invalid team configuration or service registration. Start both dedicated controllers.",
        ),
    });
    if (!clientSecret)
      return yield* new CrewError("TEAM_CONFIG", "Set ABRACODE_OIDC_CLIENT_SECRET");
    const client = yield* Effect.tryPromise({
      try: () => discoverIssuer(cfg.issuer, cfg.clientId, clientSecret),
      catch: () => new CrewError("TEAM_OIDC", "OIDC discovery failed"),
    });
    const fs = yield* FileSystem.FileSystem;
    const teams: TeamWorkspace[] = [];
    const notebooks = new Set<string>();
    for (const team of cfg.teams) {
      const path = join(team.home, "abracode.yaml");
      const config = yield* resolveConfig(team.home, path, yield* fs.readFileString(path));
      const memos = config.memos ?? (yield* readDevNotebook(config));
      const paths = [
        config.work_database,
        config.repository_root,
        ...config.repositories.flatMap((r) => (r.path ? [r.path] : [])),
        ...(config.memory?.enabled ? [config.memory.directory] : []),
        ...(memos && "token_file" in memos ? [memos.token_file] : []),
      ];
      yield* Effect.try({
        try: () => {
          if (statSync(config.work_database).nlink !== 1) throw Error("Aliased work database");
          for (const path of paths) {
            let parent = resolve(path);
            while (!existsSync(parent)) parent = dirname(parent);
            if (!resolve(path).startsWith(team.home + sep) || realpathSync(parent) !== parent)
              throw Error("Team data must be under its own controller home");
          }
          if (memos) {
            const instance = new URL(memos.instance).origin;
            if (notebooks.has(instance)) throw Error("Shared notebook");
            notebooks.add(instance);
          }
        },
        catch: () =>
          new CrewError(
            "TEAM_CONFIG",
            "Expected team-private repository, work, memory and notebook settings",
          ),
      });
      const discover = Service.discover({ file: team.service, version: OPENCODE_VERSION }).pipe(
        Effect.provideService(FileSystem.FileSystem, fs),
      );
      const endpoint = yield* discover;
      if (!endpoint?.auth || endpoint.url !== team.registration.url)
        return yield* new CrewError("TEAM_SERVICE", "Team controller unavailable");
      const native = yield* makeClient(endpoint);
      const supervisor = yield* findSupervisor(native, team.home);
      if (!supervisor || supervisor.agent !== "abra" || supervisor.location.directory !== team.home)
        return yield* new CrewError("TEAM_SERVICE", "Expected the team's own Abra session");
      if (
        !(yield* native
          .rpc(webGateway)
          .teamWorkspace({ session_id: supervisor.id }, { location: { directory: team.home } }))
      )
        return yield* new CrewError(
          "TEAM_SERVICE",
          "Restart the dedicated controller in team mode",
        );
      const sessions = yield* Effect.acquireRelease(
        Effect.try(() => new TeamSessions(team.directory)),
        (s) => Effect.sync(() => s.close()),
      );
      teams.push({
        name: team.name,
        group: team.group,
        backend: new NativeWebBackend(team.home, supervisor.id, discover, true),
        sessions,
      });
    }
    return new TeamAccess(
      teams,
      new BrowserLogin(client, `http://web.abra.localhost:${port}${callbackPath}`),
    );
  });
