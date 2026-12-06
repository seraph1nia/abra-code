import { dirname, resolve, sep } from "node:path";
import { readFileSync, realpathSync } from "node:fs";
import { Clock, Effect, Exit, FileSystem, Schema, Scope } from "effect";
import { Service } from "@opencode/client/effect/service";
import { AbsolutePath, LockKey } from "@abracode/contracts/identities";
import { OPENCODE_VERSION, makeClient } from "../opencode/client.ts";
import { findSupervisor } from "../opencode/supervisor.ts";
import {
  reservedTeamMemory,
  teamDirectory,
  teamListenerLock,
  teamServiceFile,
} from "../config/team-resources.ts";
import { FileLocks } from "../storage/lock.ts";
import { CrewError } from "../domain.ts";
import type { TeamControllerIdentity } from "./protocol.ts";
import { TeamAccess, type TeamWorkspace } from "./team-access.ts";
import { BrowserLogin, callbackPath, discoverIssuer } from "./team-auth.ts";
import { TeamSessions } from "./team-sessions.ts";
import { NativeWebBackend } from "./backend.ts";
import { canonicalJSON } from "../presentation/identity.ts";

const word = Schema.Trim.check(Schema.isMinLength(1));
const configSchema = Schema.Struct({
  issuer: word,
  clientId: word,
  teams: Schema.Array(Schema.Struct({ name: word, group: word, home: word })).check(
    Schema.isMinLength(2),
    Schema.isMaxLength(10),
  ),
});
const contains = (parent: string, child: string) => child.startsWith(parent + sep);
const overlap = (a: string, b: string) => a === b || contains(a, b) || contains(b, a);
export function controllerResourcesConflict(
  identity: TeamControllerIdentity,
  other: TeamControllerIdentity,
  url: string,
  otherURL: string,
) {
  const paths = [
    identity.home,
    identity.memory_reservation,
    ...identity.coding_installations.map((c) => c.state_directory),
  ];
  const peers = [
    other.home,
    other.memory_reservation,
    ...other.coding_installations.map((c) => c.state_directory),
  ];
  return (
    url === otherURL ||
    identity.session_id === other.session_id ||
    (identity.notebook_origin !== undefined &&
      identity.notebook_origin === other.notebook_origin) ||
    paths.some((a) => peers.some((b) => overlap(a, b))) ||
    identity.coding_installations.some((a) =>
      other.coding_installations.some((b) => a.installation_uid === b.installation_uid),
    )
  );
}

export function readTeamInstallation(file: string) {
  const config = Schema.decodeSync(Schema.fromJsonString(configSchema), {
    onExcessProperty: "error",
  })(readFileSync(file, "utf8"));
  const teams = config.teams.map((t) => ({
    ...t,
    home: AbsolutePath.make(realpathSync(resolve(dirname(file), t.home))),
  }));
  for (const [index, a] of teams.entries())
    for (const b of teams.slice(index + 1)) {
      const paths = [a.home, reservedTeamMemory(a.home)];
      const peers = [b.home, reservedTeamMemory(b.home)];
      if (
        paths.some((p) => peers.some((q) => overlap(p, q))) ||
        a.name === b.name ||
        a.group === b.group
      )
        throw Error("Expected independent teams, groups and controller homes");
    }
  return { ...config, teams };
}

const install = (file: string, clientSecret: string, port: number) =>
  Effect.gen(function* () {
    const cfg = yield* Effect.try({
      try: () => readTeamInstallation(file),
      catch: () => new CrewError("TEAM_CONFIG", "Expected a manifest with 2–10 independent teams"),
    });
    if (!clientSecret)
      return yield* new CrewError("TEAM_CONFIG", "Set ABRACODE_OIDC_CLIENT_SECRET");
    const directories = new Map<string, AbsolutePath>();
    for (const { home, name } of cfg.teams.toSorted((a, b) => (a.home < b.home ? -1 : 1))) {
      const directory = yield* teamDirectory(home);
      if (!directory)
        return yield* new CrewError("TEAM_CONFIG", "Team session directory is unavailable");
      yield* teamListenerLock(home, directory);
      const path = AbsolutePath.make(directory);
      yield* new FileLocks(path)
        .acquire(LockKey.make("web-listener"))
        .pipe(
          Effect.mapError((cause) =>
            cause.code === "LOCKED"
              ? new CrewError(
                  "TEAM_LISTENER",
                  `A web listener already serves the session store for ${name}`,
                )
              : cause,
          ),
        );
      directories.set(home, path);
    }
    const client = yield* Effect.tryPromise({
      try: () => discoverIssuer(cfg.issuer, cfg.clientId, clientSecret),
      catch: () => new CrewError("TEAM_OIDC", "OIDC discovery failed"),
    });
    const fs = yield* FileSystem.FileSystem;
    const clock = yield* Clock.Clock;
    const nowMillis = () => clock.currentTimeMillisUnsafe();
    const teams: TeamWorkspace[] = [];
    const admitted = new Map<string, { identity: TeamControllerIdentity; url: string }>();
    for (const team of cfg.teams) {
      const directory = directories.get(team.home)!;
      const discover = teamServiceFile(team.home).pipe(
        Effect.flatMap((file) => Service.discover({ file, version: OPENCODE_VERSION })),
        Effect.provideService(FileSystem.FileSystem, fs),
        Effect.filterOrFail(
          (endpoint): endpoint is NonNullable<typeof endpoint> =>
            !!endpoint?.auth && /^http:\/\/127\.0\.0\.1:[0-9]+$/.test(endpoint.url),
          () =>
            new CrewError(
              "TEAM_SERVICE",
              "Expected an authenticated team controller on private loopback",
            ),
        ),
      );
      const endpoint = yield* discover;
      const native = yield* makeClient(endpoint);
      const supervisor = yield* findSupervisor(native, team.home);
      if (!supervisor)
        return yield* new CrewError("TEAM_SERVICE", "Expected the team's own Abra session");

      const backend = new NativeWebBackend(
        team.home,
        supervisor.id,
        discover,
        (identity, { url }) =>
          Effect.gen(function* () {
            const previous = admitted.get(team.home);
            if (previous && canonicalJSON(previous.identity) !== canonicalJSON(identity))
              return yield* new CrewError(
                "TEAM_CONFIG",
                "Returning controller has conflicting resources or identity; preserve its original cell binding",
              );
            if (
              identity.session_directory !== directory ||
              !contains(team.home, identity.work_database) ||
              !contains(team.home, identity.repository_root) ||
              identity.memory_reservation !== reservedTeamMemory(team.home)
            )
              return yield* new CrewError("TEAM_CONFIG", "Expected private controller resources");

            for (const [home, peer] of admitted) {
              if (home === team.home) continue;
              const other = peer.identity;
              if (controllerResourcesConflict(identity, other, url, peer.url))
                return yield* new CrewError(
                  "TEAM_CONFIG",
                  "Team controllers have conflicting resources",
                );
            }
            admitted.set(team.home, { identity, url });
          }),
      );
      yield* backend.verifyConnection();
      const sessions = yield* Effect.acquireRelease(
        Effect.try(() => new TeamSessions(directory, nowMillis)),
        (s) => Effect.sync(() => s.close()),
      );
      teams.push({ name: team.name, group: team.group, backend, sessions });
    }
    return new TeamAccess(
      teams,
      new BrowserLogin(client, `http://web.abra.localhost:${port}${callbackPath}`, nowMillis),
    );
  });

/** Startup failures release partial ownership even if the caller keeps its scope open. */
export const teamInstallation = (file: string, clientSecret: string, port: number) =>
  Effect.gen(function* () {
    const scope = yield* Scope.fork(yield* Effect.scope);
    return yield* install(file, clientSecret, port).pipe(
      Scope.provide(scope),
      Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause))),
    );
  });
