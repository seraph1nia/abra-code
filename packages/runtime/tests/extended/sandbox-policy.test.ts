import { nativeEnvironment } from "../helpers/native-environment.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { Effect, Schedule } from "effect";
import { Agent } from "@opencode/schema/agent";
import * as Id from "@abracode/contracts/identities";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { nativePermissions } from "@abracode/agents/policy";
import { git, sourceBundle, temporaryGit } from "@abracode/agents/sandbox-git";
import { Ax } from "../../src/sandbox/ax.ts";
import { nativeDomain } from "../../src/opencode/native-call.ts";
import { actorLocation } from "../../src/sandbox/workspace.ts";
import { sandboxServices } from "../../src/sandbox/services.ts";
import { candidateRef, candidateFingerprint } from "../../src/sandbox/objects.ts";
import { adoptCandidate } from "../../src/sandbox/adoption.ts";
import { CodingChecks } from "../../src/workflow/checks.ts";
import { Reports } from "../../src/reporting/reports.ts";
import { Git } from "../../src/git/repository.ts";
import { ProcessRunner } from "../../src/process.ts";
import { scopeIdentity } from "../../src/work/scope.ts";
import { CrewError } from "../../src/domain.ts";
import { retainedExecution } from "../helpers/retained-execution.ts";
import { run } from "../effects.ts";

const state = process.env.ABRA_CODING_ENVIRONMENT ? nativeEnvironment().state_directory : undefined;
const template = process.env.ABRA_CODING_ENVIRONMENT;
test.skipIf(!state || !template)(
  "sandbox workers investigate freely while native edits and accepted reports stay scoped",
  { timeout: 420000 },
  async (t) => {
    const environment = nativeEnvironment();
    const substrate = new Ax(environment);
    t.onTestFinished(() => substrate.close());
    const proof: object[] = [];
    const activeActors = new Set<string>();
    let passed = false;
    const revision = await git(process.cwd(), "rev-parse", "HEAD");
    t.onTestFinished(async () => {
      const evidence = process.env.ABRACODE_TEST_EVIDENCE_DIR;
      if (evidence) {
        await mkdir(evidence, { recursive: true });
        await writeFile(
          join(evidence, "sandbox-guards.json"),
          JSON.stringify(
            {
              result: passed ? "pass" : "fail",
              revision,
              template,
              roles: proof,
              cleanup_complete: activeActors.size === 0,
            },
            null,
            2,
          ) + "\n",
        );
      }
    });
    await temporaryGit(async (root) => {
      await git(root, "init", "-q");
      await git(root, "config", "user.name", "Fixture");
      await git(root, "config", "user.email", "fixture@localhost");
      await mkdir(join(root, "files"));
      await mkdir(join(root, "openspec/changes/assigned"), { recursive: true });
      await writeFile(join(root, "files/source.txt"), "original\n");
      await writeFile(join(root, "openspec/changes/assigned/source.md"), "original\n");
      await symlink("source.txt", join(root, "files/alias.txt"));
      await symlink("source.md", join(root, "openspec/changes/assigned/alias.md"));
      await symlink(".git", join(root, "control"));
      await writeFile(join(root, ".gitignore"), "node_modules/\n");
      await writeFile(
        join(root, "package.json"),
        JSON.stringify({
          name: "sandbox-guard-fixture",
          private: true,
          scripts: {
            test: "node -e \"require('node:assert/strict').equal(1+1,2);console.log('scoped fixture test passed')\"",
          },
        }),
      );
      await promisify(execFile)("pnpm", ["install", "--offline", "--ignore-scripts"], {
        cwd: root,
      });
      await git(root, "add", ".");
      await git(root, "commit", "-qm", "Guard fixture base");
      const base = Id.Commit.make(await git(root, "rev-parse", "HEAD"));
      const tree = Id.GitTree.make(await git(root, "rev-parse", "HEAD^{tree}"));
      const data = await sourceBundle(root, base);
      const contract = {
        goal: "Investigate fixture",
        acceptance: ["Explain fixture"],
        constraints: [],
      };
      const scope = {
        schema_version: 1 as const,
        revision: 1,
        contract,
        fingerprint: scopeIdentity(1, contract),
      };
      for (const role of ["explore", "apply", "review", "research"] as const) {
        const sessionID = Id.SessionId.make("ses_guard" + role);
        const agent = Agent.ID.make("guard-" + role);
        const actor = await substrate.provision(
          { guard_policy: randomUUID(), role },
          {
            agent: {
              [agent]: {
                description: "Disposable guard fixture",
                mode: "primary",
                prompt:
                  "Follow the synthetic guard fixture request. Use a native file editing tool when requested; do not delegate or report to the controller unless requested.",
                permissions: nativePermissions(role, "assigned", ["/workspace"]),
              },
            },
          },
        );
        activeActors.add(actor.uid);
        let workers: ReturnType<typeof sandboxServices> | undefined;
        try {
          await substrate.resume(actor);
          await run(
            substrate.withClient(actor, (client) =>
              Effect.gen(function* () {
                const rpc = nativeDomain(client.rpc(workerChannel));
                const options = { location: actorLocation };
                const f = yield* Effect.promise(() =>
                  retainedExecution({
                    workflow_policy:
                      role === "research"
                        ? "research-only"
                        : role === "explore"
                          ? "full-openspec"
                          : "lightweight-fix",
                    current_phase:
                      role === "review"
                        ? "verifying"
                        : role === "research"
                          ? "researching"
                          : role === "explore"
                            ? "exploring"
                            : "applying",
                    active_role: role,
                    object_directory: Id.AbsolutePath.make(root),
                    base_commit: base,
                    target_branch: Id.BranchName.make("main"),
                    plan_fingerprint: scope.fingerprint,
                    scope,
                    [role + "_session_id"]: sessionID,
                    prompt_id: Id.MessageId.make("msg_guard" + role),
                  }),
                );
                const assignment = {
                  role,
                  actor_uid: actor.uid,
                  issue_id: f.execution.issue_id,
                  execution_id: f.execution.execution_id,
                  generation: 0,
                  session_id: sessionID,
                  prompt_id: f.execution.prompt_id!,
                  browser_layout: "external-v1" as const,
                  ...(role === "explore" && { change: Id.ChangeName.make("assigned") }),
                };
                const route = {
                  assignment,
                  name: actor.name,
                  profile_uid: actor.profile_uid,
                  ...(actor.ax && { ax: actor.ax }),
                  environment,
                };
                yield* rpc
                  .bind(assignment, options)
                  .pipe(Effect.retry({ times: 15, schedule: Schedule.spaced("400 millis") }));
                yield* rpc.source({ assignment, base, data }, options);
                yield* nativeDomain(client.location).reload();
                yield* rpc
                  .bind(assignment, options)
                  .pipe(Effect.retry({ times: 15, schedule: Schedule.spaced("400 millis") }));
                assert.equal((yield* rpc.inventory({}, options)).guard_version, 2);
                const sessions = nativeDomain(client.session);
                yield* sessions.create({
                  id: sessionID,
                  ...options,
                  agent,
                  model: {
                    providerID: Id.ProviderId.make("abra-gateway"),
                    id: Id.ModelId.make("abra-apply"),
                  },
                  permissions: nativePermissions(role, "assigned", ["/workspace"]),
                });
                const shell = (command: string) =>
                  Effect.gen(function* () {
                    yield* sessions.shell({ sessionID, command });
                    const messages = yield* sessions.context({ sessionID });
                    const observation = messages.findLast(
                      (message) => message.type === "shell" && message.command === command,
                    );
                    assert.ok(observation?.type === "shell", "Native shell observation retained");
                    assert.equal(observation.status, "exited");
                    const output = yield* nativeDomain(client.shell).output({
                      id: observation.shellID,
                      ...options,
                      limit: 16384,
                    });
                    assert.equal(observation.exit, 0, output.data.output);
                    return output.data.output;
                  });
                const commands =
                  "git log -1 --oneline && pnpm install --offline --frozen-lockfile --ignore-scripts && pnpm test && agent-browser --version";
                const result = yield* shell(commands);
                assert.match(result, /scoped fixture test passed/);
                const permission = (path: string) =>
                  nativeDomain(client.permission).create({
                    sessionID,
                    agent,
                    action: "edit",
                    resources: [path],
                  });
                assert.equal((yield* permission("control/config")).effect, "deny");
                assert.equal(
                  (yield* nativeDomain(client.permission).create({
                    sessionID,
                    agent,
                    action: "abra_work_finish",
                    resources: ["*"],
                  })).effect,
                  "deny",
                );
                let e = yield* f.records.commitOwned(f.execution, {
                  sandbox_actor: {
                    current: route,
                    earlier: [],
                    ...(role === "review" && {
                      candidate: { base, head: base, scope: scope.fingerprint, assignment },
                    }),
                  },
                  ...(role === "review" && {
                    verification_receipt: {
                      fingerprint: candidateFingerprint(base),
                      commands: [],
                      at: Id.timestampAt(0),
                    },
                  }),
                });
                workers = sandboxServices(f.records);
                let accepted: object | undefined;
                let nativeEditors: string[] = [];
                if (role === "apply" || role === "explore") {
                  const path =
                    role === "apply" ? "files/alias.txt" : "openspec/changes/assigned/alias.md";
                  assert.equal((yield* permission(path)).effect, "allow");
                  yield* sessions.prompt({
                    sessionID,
                    id: assignment.prompt_id,
                    text: `Use a native patch/edit tool to update ONLY ${path} from original to edited. Edit through this symlink; preserve the symlink and change its target. Do not use shell for this edit. Then stop.`,
                    delivery: "queue",
                  });
                  yield* nativeDomain(client.experimental.session).wait({ sessionID });
                  const context = yield* sessions.context({ sessionID });
                  const edits = context
                    .flatMap((m) => ("content" in m ? m.content : []))
                    .filter(
                      (part) =>
                        part.type === "tool" &&
                        ["patch", "edit", "write"].includes(part.name) &&
                        part.state.status === "completed",
                    );
                  assert.ok(edits.length, "A real native editing tool followed the internal alias");
                  nativeEditors = edits.map((part) => (part.type === "tool" ? part.name : ""));
                  const target =
                    role === "apply" ? "files/source.txt" : "openspec/changes/assigned/source.md";
                  assert.match(
                    yield* shell(
                      `node -e "require('node:assert/strict').equal(require('node:fs').readFileSync('${target}','utf8').trim(),'edited');console.log('alias target verified')"`,
                    ),
                    /alias target verified/,
                  );
                  if (role === "explore") {
                    yield* rpc.plan({ assignment, before: tree, head: base }, options);
                  } else {
                    yield* shell(
                      "git add files/source.txt && git commit -m local-checkpoint && printf 'remaining\\n' > remaining.txt",
                    );
                    const localCommit = (yield* shell("git rev-parse HEAD")).trim();
                    let lostHead: Id.Commit | undefined;
                    const lost = yield* adoptCandidate(f.records, e, assignment, () =>
                      rpc.candidate({ assignment, base }, options).pipe(
                        Effect.tap((offered) =>
                          Effect.sync(() => {
                            lostHead = offered.head;
                          }),
                        ),
                        Effect.flatMap(() =>
                          Effect.fail(
                            new CrewError(
                              "SANDBOX_UNAVAILABLE",
                              "Injected loss of the committed candidate reply",
                            ),
                          ),
                        ),
                      ),
                    ).pipe(Effect.result);
                    assert.equal(lost._tag, "Failure");
                    assert.equal(
                      (yield* f.records.execution(e.issue_id))?.sandbox_actor?.candidate,
                      undefined,
                    );
                    const offered = yield* rpc.candidate({ assignment, base }, options);
                    assert.equal(
                      offered.head,
                      lostHead,
                      "Retry recovers the original committed candidate",
                    );
                    e = yield* adoptCandidate(f.records, e, assignment, () =>
                      Effect.succeed(offered),
                    );
                    assert.equal(
                      yield* Effect.promise(() =>
                        git(root, "show", offered.head + ":remaining.txt"),
                      ),
                      "remaining",
                    );
                    accepted = {
                      local_commit: localCommit,
                      candidate: offered.head,
                      lost_candidate_reply: true,
                      accepted_candidates: 1,
                    };
                  }
                } else {
                  assert.equal((yield* permission("files/alias.txt")).effect, "deny");
                  yield* Effect.promise(() =>
                    mkdir(join(root, "report-home"), { recursive: true }),
                  );
                  if (role === "review")
                    yield* Effect.promise(() =>
                      git(root, "update-ref", candidateRef(sessionID), base),
                    );
                  const checks = new CodingChecks(
                    f.records,
                    new Git(new ProcessRunner()),
                    {} as never,
                    {} as never,
                    f.records.coordination,
                    {
                      get: () => f.records.execution(e.issue_id).pipe(Effect.map((e) => e!)),
                    } as never,
                    {} as never,
                    workers.execution,
                  );
                  const reports = new Reports(
                    Id.AbsolutePath.make(join(root, "report-home")),
                    f.records,
                    new Git(new ProcessRunner()),
                    f.locks,
                    {} as never,
                    () => Effect.void,
                    workers.execution,
                  );
                  const report: () => Effect.Effect<unknown, CrewError> = () =>
                    role === "review"
                      ? checks.reviewReport(sessionID, true, "Scoped fixture passed", "in_scope")
                      : reports.submit(sessionID, {
                          generation: 0,
                          report_id: Id.ReportId.make("guard-proof"),
                          conclusions: "Fixture investigated",
                          findings: [],
                          acceptance: [
                            {
                              criterion: "Explain fixture",
                              met: true,
                              evidence: "Scoped shell test passed",
                            },
                          ],
                          limitations: [],
                        });
                  yield* shell(
                    "printf 'changed\\n' > files/source.txt; git add files/source.txt; git show HEAD:files/source.txt > files/source.txt",
                  );
                  const refused = yield* Effect.result(report());
                  assert.equal(refused._tag, "Failure");
                  if (refused._tag === "Failure")
                    assert.equal(refused.failure.code, "WORKER_OUTPUT_CHANGED");
                  yield* shell("git reset --hard HEAD");
                  yield* report();
                  const reported = (yield* f.records.execution(e.issue_id))!;
                  accepted =
                    role === "review"
                      ? { review_fingerprint: reported.review_receipt!.fingerprint }
                      : { report_hash: reported.report_receipt!.hash };
                }
                yield* rpc.bind(
                  {
                    assignment: {
                      ...assignment,
                      session_id: Id.SessionId.make("ses_replaced" + role),
                      prompt_id: Id.MessageId.make("msg_replaced" + role),
                    },
                    previous: assignment,
                  },
                  options,
                );
                assert.equal(
                  (yield* nativeDomain(client.permission).create({
                    sessionID,
                    agent,
                    action: "read",
                    resources: ["files/source.txt"],
                  })).effect,
                  "deny",
                );
                proof.push({
                  role,
                  commands,
                  shell: "passed",
                  native_alias_edit: role === "apply" || role === "explore",
                  native_editors: nativeEditors,
                  accepted,
                  protected_edit: "denied",
                  stale_permission: "denied",
                  management: "denied",
                  clean_report: role === "review" || role === "research",
                  staged_only_report:
                    role === "review" || role === "research" ? "refused" : "not applicable",
                  actor: actor.uid,
                });
              }),
            ),
          );
        } catch (error) {
          // Retain transport structure without bodies, headers, prompts or credentials.
          const structure = (value: unknown, depth = 0): unknown => {
            if (!value || typeof value !== "object" || depth > 4) return typeof value;
            const object = value as Record<string, unknown>;
            const request = object.request as { url?: string; method?: string } | undefined;
            const response = object.response as { status?: number } | undefined;
            return {
              keys: Object.keys(object),
              tag: object._tag,
              code: object.code,
              status: object.status,
              request: request?.url
                ? {
                    method: request.method,
                    path: new URL(request.url, "http://workspace").pathname,
                  }
                : undefined,
              response_status: response?.status,
              cause: structure(object.cause ?? object.details ?? object.reason, depth + 1),
            };
          };
          console.error("Native policy boundary", role, JSON.stringify(structure(error)));
          throw error;
        } finally {
          if (workers) await run(workers.close);
          await substrate.retire(actor);
          activeActors.delete(actor.uid);
        }
      }
    });
    passed = true;
  },
);
