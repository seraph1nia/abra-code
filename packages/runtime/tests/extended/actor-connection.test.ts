import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { test } from "vite-plus/test";
import { Effect, Schedule } from "effect";
import { git, sourceBundle, temporaryGit } from "@abracode/agents/sandbox-git";
import {
  Commit,
  ExecutionId,
  IssueId,
  SessionId,
  MessageId,
  AbsolutePath,
} from "@abracode/contracts/identities";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { Substrate } from "../../src/sandbox/substrate.ts";
import { actorLocation } from "../../src/sandbox/workspace.ts";
import { nativeDomain } from "../../src/opencode/native-call.ts";

async function retainProbe(name: string, proof: object) {
  const directory = process.env.ABRACODE_TEST_EVIDENCE_DIR;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, name), JSON.stringify(proof, null, 2) + "\n");
}

const state = process.env.ABRA_SANDBOX_STATE;
const template = process.env.ABRA_WORKER_TEMPLATE;
test.skipIf(!state || !template)(
  "pinned actor imports Git before location reload and keeps its role binding",
  { timeout: 120000 },
  async (t) => {
    const substrate = new Substrate({
      mode: "substrate",
      state_directory: AbsolutePath.make(state!),
      template: template!,
      api_port: Number(process.env.ABRA_API_PORT ?? 18443),
      router_port: Number(process.env.ABRA_ROUTER_PORT ?? 18444),
    });
    t.onTestFinished(async () => substrate.close());
    const identity = { fixture: randomUUID() };
    const actor = await substrate.provision(
      identity,
      { agent: { probe: { description: "Disposable diff probe", mode: "primary" } } },
      true,
    );
    try {
      await substrate.resume(actor);
      await temporaryGit(async (root) => {
        await git(root, "init", "--bare");
        const seed = join(root, "fixture-seed");
        await writeFile(seed, "original\n");
        const blob = await git(root, "hash-object", "-w", seed);
        await git(root, "update-index", "--add", "--cacheinfo", "100644," + blob + ",tracked.txt");
        const tree = await git(root, "write-tree");
        const base = Commit.make(
          await git(
            root,
            "-c",
            "user.name=fixture",
            "-c",
            "user.email=fixture@localhost",
            "commit-tree",
            tree,
            "-m",
            "Issue base",
          ),
        );
        await git(root, "update-ref", "refs/heads/main", base);
        const data = await sourceBundle(root, base);
        await Effect.runPromise(
          substrate.withClient(actor, (c) =>
            Effect.gen(function* () {
              const assignment = {
                actor_uid: actor.uid,
                role: "apply" as const,
                issue_id: IssueId.make("probe"),
                execution_id: ExecutionId.make("abra-" + identity.fixture),
                generation: 1,
                session_id: SessionId.make("ses_assignmentprobe"),
                prompt_id: MessageId.make("msg_assignmentprobe"),
              };
              const rpc = nativeDomain(c.rpc(workerChannel));
              const options = { location: actorLocation };
              const diff = () =>
                nativeDomain(c.vcs).diff({
                  ...options,
                  mode: "branch",
                  base,
                  untracked: "files",
                  context: 3,
                });
              yield* rpc
                .bind(assignment, options)
                .pipe(Effect.retry({ times: 15, schedule: Schedule.spaced("400 millis") }));
              yield* diff();
              yield* rpc.source({ assignment, base, data }, options);
              yield* nativeDomain(c.location).reload();
              yield* rpc
                .bind(assignment, options)
                .pipe(Effect.retry({ times: 15, schedule: Schedule.spaced("400 millis") }));
              assert.equal((yield* diff()).data.length, 0);
              assert.ok(
                (yield* nativeDomain(c.agent).list(options)).data.some((a) => a.id === "probe"),
              );
              const session = nativeDomain(c.session);
              const first = yield* session.create({ id: assignment.session_id, ...options });
              const shell = (command: string) => session.shell({ sessionID: first.id, command });
              yield* shell("echo first > plain.txt");
              const untracked = (yield* diff()).data;
              assert.equal(untracked[0]?.file, "plain.txt");
              assert.equal(untracked[0]?.status, "added");
              assert.match(untracked[0].patch, /^\+first$/m);
              yield* shell("git add plain.txt");
              assert.deepEqual((yield* diff()).data, untracked);
              yield* shell(
                "git -c user.name=fixture -c user.email=fixture@localhost commit -m intermediate && echo second >> plain.txt && echo another > other.txt",
              );
              const working = (yield* diff()).data;
              assert.deepEqual(working.map((e) => e.file).sort(), ["other.txt", "plain.txt"]);
              assert.match(working.find((e) => e.file === "plain.txt")!.patch, /\+first\n\+second/);
              yield* shell("echo edited > tracked.txt");
              const combined = (yield* diff()).data;
              assert.deepEqual(
                combined
                  .map(
                    (e) =>
                      [
                        e.file,
                        e.status,
                        e.patch.split("\n").filter((l) => /^[+-](?![+-])/.test(l)),
                      ] as const,
                  )
                  .sort((a, b) => a[0].localeCompare(b[0])),
                [
                  ["other.txt", "added", ["+another"]],
                  ["plain.txt", "added", ["+first", "+second"]],
                  ["tracked.txt", "modified", ["-original", "+edited"]],
                ],
              );
              yield* shell("git add tracked.txt");
              assert.deepEqual((yield* diff()).data, combined);
              const next = { ...assignment, session_id: SessionId.make("ses_secondprobe") };
              yield* rpc.bind({ previous: assignment, assignment: next }, options);
              assert.equal(
                (yield* session.create({ id: next.session_id, ...options })).id,
                next.session_id,
              );
              yield* Effect.promise(() =>
                retainProbe("actor-git-binding.json", { actor, base, assignment, next }),
              );
            }),
          ),
        );
      });
    } finally {
      await substrate.retire(actor);
    }
  },
);

test.skipIf(!state || !template)(
  "a replacement actor cannot accept a write through an old assignment",
  { timeout: 120000 },
  async (t) => {
    const environment = {
      mode: "substrate" as const,
      state_directory: AbsolutePath.make(state!),
      template: template!,
      api_port: Number(process.env.ABRA_API_PORT ?? 18443),
      router_port: Number(process.env.ABRA_ROUTER_PORT ?? 18444),
    };
    const substrate = new Substrate(environment);
    t.onTestFinished(async () => substrate.close());
    const identity = { fixture: randomUUID() };
    const old = await substrate.provision(identity, {}, true);
    let current = old;
    try {
      await substrate.resume(old);
      class ReplacingRoute extends Substrate {
        override async get(name: string) {
          const observed = await super.get(name);
          if (current.uid === old.uid) {
            await substrate.retire(old);
            current = await substrate.provision(identity, {}, true);
            await substrate.resume(current);
            await Effect.runPromise(
              substrate
                .withClient(current, (c) => nativeDomain(c.session).list({}))
                .pipe(Effect.retry({ times: 20, schedule: Schedule.spaced("300 millis") })),
            );
          }
          return observed;
        }
      }
      const create = { id: SessionId.make("ses_replacementproof"), location: actorLocation };
      await assert.rejects(
        Effect.runPromise(
          new ReplacingRoute(environment, substrate.access).withClient(old, (c) =>
            nativeDomain(c.session).create(create),
          ),
        ),
        /replaced/,
      );
      assert.equal(current.name, old.name);
      assert.notEqual(current.uid, old.uid);
      await Effect.runPromise(
        substrate.withClient(current, (c) =>
          Effect.gen(function* () {
            const sessions = nativeDomain(c.session);
            assert.ok(!(yield* sessions.list({})).data.some((s) => s.id === create.id));
            assert.equal((yield* sessions.create(create)).id, create.id);
          }),
        ),
      );
      await retainProbe("actor-replacement.json", {
        old,
        replacement: current,
        stale_route_write_rejected: true,
        fresh_route_session: create.id,
      });
    } finally {
      await substrate.retire(current);
    }
  },
);
