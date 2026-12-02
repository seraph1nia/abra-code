import { mkdir, symlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { Effect } from "effect";
import { NodeFileSystem } from "@effect/platform-node";
import { Service } from "@opencode/client/effect/service";
import { AbsolutePath } from "@abracode/contracts/identities";
import { runtimePaths } from "../../src/config/identity.ts";
import { makeClient, OPENCODE_VERSION } from "../../src/opencode/client.ts";
import { findSupervisor } from "../../src/opencode/supervisor.ts";
import { command } from "../e2e/install.ts";

export async function teamController(root: string, name: string) {
  const home = AbsolutePath.make(join(root, name));
  const service = runtimePaths(home).service;
  const directory = join(home, ".abracode/team-web");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const plugin = join(home, ".opencode/plugins/abracode");
  await mkdir(dirname(plugin), { recursive: true });
  await symlink(resolve(".opencode/plugins/abracode"), plugin);
  await symlink(resolve("node_modules"), join(home, "node_modules"));
  const base = "version: 1\nmodels: {default: {providerID: fixture, id: fixture}}\n";
  await writeFile(join(home, "abracode.yaml"), base);
  const selected = join(home, "selected.yaml");
  const configure = (extra = "") => writeFile(selected, base + extra);
  await configure();
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    ABRACODE_HOME: home,
    ABRACODE_CONFIG: selected,
    XDG_CONFIG_HOME: join(home, "account/config"),
    XDG_DATA_HOME: join(home, "account/data"),
    XDG_CACHE_HOME: join(home, "account/cache"),
    XDG_STATE_HOME: join(home, ".abracode/state"),
  };
  const cli = (...args: string[]) =>
    command(resolve("node_modules/.bin/tsx"), [resolve("scripts/cli.ts"), ...args], {
      cwd: home,
      env,
      timeout: 25000,
    });
  const native = <A, E>(effect: Effect.Effect<A, E, import("effect").FileSystem.FileSystem>) =>
    Effect.runPromise(effect.pipe(Effect.provide(NodeFileSystem.layer)));
  const connect = () =>
    native(
      Effect.gen(function* () {
        const endpoint = yield* Service.discover({ file: service, version: OPENCODE_VERSION });
        if (!endpoint) throw Error("Controller unavailable");
        const client = yield* makeClient(endpoint);
        const supervisor = yield* findSupervisor(client, home);
        if (!supervisor) throw Error("Supervisor unavailable");
        return { client, supervisor, location: { directory: home } };
      }),
    );
  return {
    home,
    directory,
    service,
    selected,
    env,
    configure,
    cli,
    connect,
    stop: () => native(Service.stop({ file: service, pty: "clear" })),
  };
}
