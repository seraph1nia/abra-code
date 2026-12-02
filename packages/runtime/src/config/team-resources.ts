import { lstatSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { Effect } from "effect";
import { CrewError, type Config, type OnboardInput, type Project } from "../domain.ts";
import type { Git } from "../git/repository.ts";
import { AbsolutePath } from "@abracode/contracts/identities";
import { remoteIdentity } from "../git/source.ts";
import { devNotebookPath } from "./memos.ts";
import { runtimePaths } from "./identity.ts";

type PathKind = "file" | "directory";

function entry(path: string) {
  // lstat also detects a dangling alias to a resource that does not exist yet.
  return lstatSync(path, { throwIfNoEntry: false });
}

function ownedPath(home: string, path: string, kind: PathKind) {
  if (!path.startsWith(home + sep) || !resolve(path).startsWith(home + sep))
    throw Error("Resource is outside the controller home");
  const parts = path
    .slice(home.length + 1)
    .split(sep)
    .filter((part) => part && part !== ".");
  let cursor = home;
  for (const [index, part] of parts.entries()) {
    if (part === "..") {
      if (cursor === home) throw Error("Resource leaves the controller home");
      cursor = dirname(cursor);
      continue;
    }
    cursor = join(cursor, part);
    const stat = entry(cursor);
    if (!stat) continue;
    const file = kind === "file" && index === parts.length - 1;
    if (file ? !stat.isFile() || stat.nlink !== 1 : !stat.isDirectory())
      throw Error("Unexpected or aliased resource");
  }
}

function check<A>(resource: string, validate: () => A) {
  return Effect.try({
    try: validate,
    catch: () => new CrewError("TEAM_CONFIG", `Expected private team ${resource}`),
  });
}

export const teamDirectory = (home: string) =>
  check("session storage", () => {
    const directory = join(home, ".abracode/team-web");
    const stat = entry(directory);
    if (!stat) return undefined;
    ownedPath(home, directory, "directory");
    if (stat.mode & 0o077) throw Error("Session storage permissions");
    for (const suffix of ["", "-wal", "-shm", "-journal"])
      ownedPath(home, join(directory, "sessions.sqlite") + suffix, "file");
    return directory;
  });

export const teamServiceFile = (home: string) =>
  check("native service registration", () => {
    const file = runtimePaths(home).service;
    ownedPath(home, file, "file");
    return file;
  });

export const teamListenerLock = (home: string, directory: string) =>
  check("session store ownership", () => {
    ownedPath(home, join(directory, "web-listener.lock"), "file");
  });

export const reservedTeamMemory = (home: string) => AbsolutePath.make(`${home}.memory`);

export const teamMemoryReservation = (config: Pick<Config, "home" | "memory">) =>
  check("memory directory", () => {
    const reserved = reservedTeamMemory(config.home);
    if (config.memory?.enabled && config.memory.directory !== reserved)
      throw Error("Unexpected memory directory");
    const stat = entry(reserved);
    if (stat && (!stat.isDirectory() || stat.mode & 0o077))
      throw Error("Aliased or shared memory directory");
    return reserved;
  });

function localSource(
  home: string,
  remote: NonNullable<OnboardInput["remote"]>,
  cwd?: OnboardInput["path"],
) {
  const identity = remoteIdentity(remote, cwd);
  if (isAbsolute(identity)) {
    // Validate the actual local pathname as well as the normalized Git identity.
    let path: string = remote;
    if (/^file:\/\//i.test(remote)) {
      const local = /^file:\/\/(?:localhost)?(\/.*)$/i.exec(remote)?.[1];
      if (!local) throw Error("Expected a local Git pathname");
      path = decodeURIComponent(local);
    }
    ownedPath(home, isAbsolute(path) ? path : `${cwd}/${path}`, "directory");
  }
}

export const teamRepositoryPaths = (
  config: Pick<Config, "home" | "repository_root">,
  declarations: readonly OnboardInput[],
) =>
  check("repository configuration", () => {
    ownedPath(config.home, config.repository_root, "directory");
    for (const { id, path, remote } of declarations) {
      if (path) ownedPath(config.home, path, "directory");
      if (remote) localSource(config.home, remote, path);
      const managed = join(config.repository_root, id);
      if (relative(config.repository_root, managed) !== id)
        throw Error("Invalid managed repository directory");
      for (const slot of [join(managed, "checkout"), join(managed, "pending")])
        ownedPath(config.home, slot, "directory");
    }
  });

/** Check declarations and retained checkouts before admitting any repository in the batch. */
export const verifyTeamRepositories = (
  config: Pick<Config, "home" | "repository_root">,
  declarations: readonly OnboardInput[],
  projects: readonly Project[],
  git: Git,
) =>
  Effect.gen(function* () {
    yield* teamRepositoryPaths(config, [...declarations, ...projects]);
    const checkouts = yield* check("repository configuration", () => {
      const candidates = new Set<AbsolutePath>();
      for (const project of projects) {
        ownedPath(config.home, project.git_common_dir, "directory");
        candidates.add(project.path);
      }
      for (const { id, path } of declarations) {
        if (path) candidates.add(path);
        for (const slot of ["checkout", "pending"])
          candidates.add(AbsolutePath.make(join(config.repository_root, id, slot)));
      }
      return [...candidates].filter((path) => entry(path));
    });
    for (const path of checkouts) {
      const current = yield* git.identity(path);
      yield* check("repository source and Git metadata", () => {
        ownedPath(config.home, current.git_common_dir, "directory");
        localSource(config.home, current.remote, current.path);
      });
    }
  });

export const teamControllerResources = (config: Config) =>
  check("work database, repository root and notebook credentials", () => {
    for (const suffix of ["", "-wal", "-shm", "-journal"])
      ownedPath(config.home, config.work_database + suffix, "file");
    ownedPath(config.home, config.repository_root, "directory");
    const native = runtimePaths(config.home);
    ownedPath(config.home, native.state, "directory");
    ownedPath(config.home, native.service, "file");
    ownedPath(config.home, native.hostConfig, "file");
    if (!config.memos) ownedPath(config.home, devNotebookPath(config), "file");
    else if ("token_file" in config.memos) ownedPath(config.home, config.memos.token_file, "file");
  }).pipe(
    Effect.andThen(() => teamMemoryReservation(config)),
    Effect.andThen(() => teamRepositoryPaths(config, config.repositories)),
  );
