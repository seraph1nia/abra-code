import assert from "node:assert/strict";
import {
  access,
  readFile,
  mkdtemp,
  mkdir,
  realpath,
  rename,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { AbsolutePath, RequestId } from "@abracode/contracts/identities";
import { Effect, Exit, Scope } from "effect";
import { NodeFileSystem } from "@effect/platform-node";
import { test, vi } from "vite-plus/test";
import { visibility } from "../../src/visibility/protocol.ts";
import { configuration } from "../../src/config/protocol.ts";
import { webGateway } from "../../src/web/protocol.ts";
import { teamInstallation } from "../../src/web/team-installation.ts";
import { workspaceServer } from "../../src/web/server.ts";
import { openWorkGraph } from "../../src/work/graph.ts";
import { resolveConfig } from "../../src/config/load.ts";
import { teamControllerResources } from "../../src/config/team-resources.ts";
import { teamController } from "../helpers/team-controller.ts";
import { removeFixture } from "../helpers/resources.ts";
import { goal } from "../helpers/work-goal.ts";
import { repo } from "../helpers/fixture-repository.ts";

const issuer = "https://issuer.example.test";
function stubIssuer() {
  const originalFetch = globalThis.fetch;
  vi.stubGlobal("fetch", (address: string, options: RequestInit) =>
    String(address) === issuer + "/.well-known/openid-configuration"
      ? Promise.resolve(
          Response.json({
            issuer,
            authorization_endpoint: issuer + "/auth",
            token_endpoint: issuer + "/token",
            jwks_uri: issuer + "/keys",
          }),
        )
      : originalFetch(address, options),
  );
}

async function manifestFor(root: string, homes: Record<string, string>) {
  const path = join(root, "teams.json");
  await writeFile(
    path,
    JSON.stringify({
      issuer,
      clientId: "abra",
      teams: Object.entries(homes).map(([name, home]) => ({ name, group: name, home })),
    }),
  );
  return teamInstallation(path, "fixture", 4097).pipe(Effect.provide(NodeFileSystem.layer));
}

test(
  "team bootstrap validates the selected config before opening its resources",
  { timeout: 45_000 },
  async (t) => {
    const root = await mkdtemp(join(await realpath(tmpdir()), "abra-team-controller-"));
    const team = await teamController(root, "payments");
    t.onTestFinished(async () => {
      try {
        await team.stop();
      } finally {
        await removeFixture(root);
      }
    });
    const foreign = join(root, "search");
    await mkdir(foreign);
    const outside = join(foreign, "work.sqlite");
    const aliased = join(team.home, "alias");
    await symlink(foreign, aliased);
    const memory = (directory: string) =>
      `memory: {enabled: true, directory: ${directory}, executable: /missing/bm}\n`;
    const baseConfig = await readFile(team.selected, "utf8");
    const validate = (extra: string) =>
      Effect.runPromise(
        resolveConfig(team.home, team.selected, baseConfig + extra).pipe(
          Effect.flatMap(teamControllerResources),
        ),
      );
    // The real CLI proves the validation is wired before bootstrap.
    await team.configure(`work_database: ${outside}\n`);
    await assert.rejects(team.cli("serve"), /Expected private team/);
    await assert.rejects(access(team.service), { code: "ENOENT" });
    for (const extra of [
      `work_database: ${outside}\n`,
      `work_database: ${join(aliased, "work.sqlite")}\n`,
      `repository_root: ${aliased}\n`,
      `repositories: [{id: foreign, remote: ${pathToFileURL(foreign).href}}]\n`,
      memory(join(team.home, "checkout")),
      memory(foreign),
      memory(foreign + ".memory"),
    ]) {
      await assert.rejects(validate(extra), { code: "TEAM_CONFIG" });
      await assert.rejects(access(outside), { code: "ENOENT" });
      await assert.rejects(access(team.service), { code: "ENOENT" });
    }
    await symlink(foreign, team.home + ".memory");
    await assert.rejects(
      validate(memory(team.home + ".memory")),
      /Expected private team memory directory/,
    );
    await unlink(team.home + ".memory");
    const work_database = AbsolutePath.make(join(team.home, "selected.sqlite"));
    await team.configure(`work_database: ${work_database}\n`);
    const issue = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const graph = yield* openWorkGraph({ work_database });
          return yield* graph.create(goal("alternate-team-config"));
        }),
      ),
    );
    await team.cli("serve");
    const { client, location } = await team.connect();
    const overview = await Effect.runPromise(
      client.rpc(visibility).overview({ issue_id: issue.id }, { location }),
    );
    assert.ok(JSON.stringify(overview).includes(issue.id));
    await assert.rejects(access(join(team.home, ".abracode/work.sqlite")), { code: "ENOENT" });
  },
);

test.skipIf(!process.env.ABRACODE_TEST_BM)(
  "team memory is private and persists through controller restart",
  { timeout: 90_000 },
  async (t) => {
    const root = await mkdtemp(join(await realpath(tmpdir()), "abra-team-memory-"));
    const scope = Scope.makeUnsafe();
    const payments = await teamController(root, "payments");
    const search = await teamController(root, "search");
    stubIssuer();
    t.onTestFinished(async () => {
      vi.unstubAllGlobals();
      try {
        await Effect.runPromise(Scope.close(scope, Exit.void));
        await Promise.all([payments.stop(), search.stop()]);
      } finally {
        await removeFixture(root);
      }
    });
    const executable = process.env.ABRACODE_TEST_BM!;
    const start = () => Promise.all([payments.cli("serve"), search.cli("serve")]);
    for (const team of [payments, search])
      await team.configure(
        `memory: {enabled: true, directory: ${team.home}.memory, executable: ${executable}}\n`,
      );
    await start();
    const install = await manifestFor(root, { Payments: payments.home, Search: search.home });
    const teams = await Effect.runPromise(install.pipe(Effect.provideService(Scope.Scope, scope)));
    const { origin } = await Effect.runPromise(
      workspaceServer({ teams, port: 0 }).pipe(Effect.provideService(Scope.Scope, scope)),
    );
    const viewer = (index: number, name: string) => {
      const team = teams.teams[index]!;
      const cookie =
        "__Host-abra-session=" +
        team.sessions.issue({
          issuer,
          name,
          subject: name,
          groups: [team.group],
        });
      const tag = teams.session(cookie)!.tag;
      return (path: string, payload?: unknown) =>
        fetch(origin + "/api/memory/" + path, {
          method: payload === undefined ? "GET" : "POST",
          headers: { cookie, origin, "x-abra-document": tag, "content-type": "application/json" },
          ...(payload !== undefined && { body: JSON.stringify(payload) }),
        });
    };
    const alice = viewer(0, "Alice"),
      bob = viewer(0, "Bob"),
      carol = viewer(1, "Carol");
    assert.equal(await (await alice("enabled")).json(), true);
    // Admission has occurred. The provider must also reject a later path alias.
    await symlink(search.home, payments.home + ".memory");
    const refused = await alice("search?query=amberquartz");
    assert.equal((await refused.json()).code, "TEAM_CONFIG");
    await unlink(payments.home + ".memory");
    const note = "Use amberquartz for the Payments rollout.";
    const published = await alice("publish", {
      request_id: "payments-memory",
      destination: { kind: "shared" },
      source: { kind: "observation" },
      content: note,
    });
    const reference = await published.json();
    assert.equal(published.status, 200, JSON.stringify(reference));
    await Promise.all([payments.stop(), search.stop()]);
    await start();
    const results = await bob("search?query=amberquartz");
    const page = await results.json();
    assert.equal(results.status, 200, JSON.stringify(page));
    assert.deepEqual(page.entries[0]?.reference, reference);
    const read = await bob("read", { reference });
    assert.equal(read.status, 200);
    assert.ok((await read.json()).body.includes(note));
    const otherSearch = await carol("search?query=amberquartz");
    assert.equal(otherSearch.status, 200);
    assert.deepEqual((await otherSearch.json()).entries, []);
    const otherRead = await carol("read", { reference });
    assert.ok(otherRead.status >= 400);
    assert.doesNotMatch(await otherRead.text(), /amberquartz/);
  },
);

test(
  "team config apply preflights every declaration and retained checkout",
  { timeout: 45_000 },
  async (t) => {
    const root = await mkdtemp(join(await realpath(tmpdir()), "abra-team-apply-"));
    const team = await teamController(root, "payments");
    t.onTestFinished(async () => {
      try {
        await team.stop();
      } finally {
        await removeFixture(root);
      }
    });
    const [retained, valid, foreign] = await Promise.all([
      Effect.runPromise(repo(team.home, "retained")),
      Effect.runPromise(repo(team.home, "valid")),
      Effect.runPromise(repo(root, "foreign")),
    ]);
    const declare = (id: string, path: string) =>
      `  - {id: ${id}, path: ${path}, verification: [["true"]]}\n`;
    const initial = "repositories:\n" + declare("retained", retained);
    const next = initial + declare("valid", valid);
    await team.configure(initial);
    await team.cli("serve");
    const { client, supervisor, location } = await team.connect();
    const apply = () =>
      Effect.runPromise(
        client
          .rpc(configuration)
          .reconcile(
            { session_id: supervisor.id, action: "apply", config_path: team.selected },
            { location },
          ),
      );
    const projects = () =>
      Effect.runPromise(
        client.rpc(webGateway).projects({ session_id: supervisor.id }, { location }),
      ).then((rows) => rows.map(({ id }) => id).sort());
    const refused = {
      message: "Expected private team repository configuration",
      data: { code: "TEAM_CONFIG" },
    };
    await apply();
    assert.deepEqual(await projects(), ["retained"]);

    const alias = join(team.home, "alias");
    await symlink(foreign, alias);
    for (const path of [foreign, alias]) {
      await team.configure(next + declare("foreign", path));
      await assert.rejects(apply(), refused);
      assert.deepEqual(await projects(), ["retained"]);
    }

    await rename(retained, retained + "-saved");
    await symlink(foreign, retained);
    await team.configure("repositories:\n" + declare("valid", valid));
    await assert.rejects(apply(), refused);
    assert.deepEqual(await projects(), ["retained"]);
    await unlink(retained);
    await rename(retained + "-saved", retained);
    await team.configure(next);
    const result = await apply();
    assert.deepEqual(
      result.outcomes.map(({ status }) => status),
      ["registered/ready", "registered/ready"],
    );
    assert.deepEqual(await projects(), ["retained", "valid"]);
  },
);

test(
  "team listener admits the effective controller identity on discovery and reconnection",
  { timeout: 60_000 },
  async (t) => {
    const root = await mkdtemp(join(await realpath(tmpdir()), "abra-team-admission-"));
    const scope = Scope.makeUnsafe();
    const payments = await teamController(root, "payments");
    const search = await teamController(root, "search");
    stubIssuer();
    t.onTestFinished(async () => {
      vi.unstubAllGlobals();
      try {
        await Effect.runPromise(Scope.close(scope, Exit.void));
        await Promise.all([payments.stop(), search.stop()]);
      } finally {
        await removeFixture(root);
      }
    });
    const install = await manifestFor(root, { Payments: payments.home, Search: search.home });
    const controllerConfig = `work_database: ${join(payments.home, "alternate.sqlite")}
`;
    await payments.configure(controllerConfig);
    await payments.cli("serve");
    await assert.rejects(
      Effect.runPromise(Effect.scoped(install)),
      /authenticated team controller/,
    );
    const savedDirectory = search.directory + "-saved";
    await rename(search.directory, savedDirectory);
    await search.cli("serve");
    await rename(savedDirectory, search.directory);
    await assert.rejects(Effect.runPromise(Effect.scoped(install)), /verifiable team identity/);
    await search.stop();
    await search.cli("serve");
    // The defaults no longer describe the running controllers.
    await writeFile(join(payments.home, "abracode.yaml"), "not a valid configuration\n");
    const listener = await Effect.runPromise(
      install.pipe(Effect.provideService(Scope.Scope, scope)),
    );
    const backend = listener.teams[0]!.backend;
    const { client, supervisor, location } = await payments.connect();
    const identity = await Effect.runPromise(
      client.rpc(webGateway).teamIdentity({ session_id: supervisor.id }, { location }),
    );
    assert.equal(identity.work_database, join(payments.home, "alternate.sqlite"));
    const idea = await Effect.runPromise(
      Effect.scoped(
        openWorkGraph(identity).pipe(
          Effect.flatMap((graph) =>
            graph.ideas.save({
              request_id: RequestId.make("team-idea"),
              content: "Payments only.",
            }),
          ),
        ),
      ),
    );
    assert.equal(
      (await Effect.runPromise(backend.work.thoughtDetail(idea))).content,
      "Payments only.",
    );
    const otherTeam = listener.teams[1]!.backend;
    assert.deepEqual((await Effect.runPromise(otherTeam.work.thoughtList({}))).entries, []);
    await assert.rejects(Effect.runPromise(otherTeam.work.thoughtDetail(idea)), /unavailable/);
    assert.equal(await Effect.runPromise(backend.memoryEnabled), false);

    await payments.stop();
    await payments.configure(controllerConfig.replace("alternate.sqlite", "second.sqlite"));
    await payments.cli("serve");
    await assert.rejects(Effect.runPromise(backend.repositories), /conflicting resources/);
    assert.deepEqual(await Effect.runPromise(listener.teams[1]!.backend.repositories), []);
    await payments.stop();
    await payments.configure(controllerConfig);
    await payments.cli("serve");
    assert.deepEqual(await Effect.runPromise(backend.repositories), []);
  },
);
