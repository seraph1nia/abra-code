import { answerCheckpoint } from "./approval-browser.ts";
import { browserProtocol, retainBrowserProof } from "./browser-proof.ts";
import { IssueId } from "@abracode/contracts/identities";
import { CrewError } from "../../../src/domain.ts";
import { Scope, Effect, Exit } from "effect";
import { reportBrowserExecutable } from "@abracode/report-export/browser";
import { NativeWebBackend } from "../../../src/web/backend.ts";
import { workspaceServer } from "../../../src/web/server.ts";
import assert from "node:assert/strict";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { repo } from "../../fixtures.ts";
import { run } from "../../effects.ts";
import { AbsolutePath } from "@abracode/contracts/identities";
import { codingInfrastructure } from "../../../src/sandbox/ax.ts";
import { nativeEnvironment } from "../../helpers/native-environment.ts";
import type { NativeHarness } from "../native-harness.ts";
import { webGateway } from "../../../src/web/protocol.ts";
import { portableRpc } from "../../helpers/portable-rpc.ts";
import { eventually } from "../native-timing.ts";
import { workerChannel } from "@abracode/contracts/workflow/worker-channel";
import { actorLocation } from "../../../src/sandbox/workspace.ts";
import { nativeDomain } from "../../../src/opencode/native-call.ts";

/** Exercise the repository bootstrap through the same controller and pinned actor image. */
export async function sandboxSetupJourney(h: NativeHarness) {
  const path = await run(repo(h.root, "setup-project"));
  const git = (...args: string[]) => promisify(execFile)("git", args, { cwd: path });
  assert.equal((await git("remote", "get-url", "origin")).stdout.trim(), path + ".git");
  await git("rm", "openspec/config.yaml");
  await git("commit", "-m", "Repository before initialization");
  await git("push", "origin", "main");
  const base = (await git("rev-parse", "HEAD")).stdout.trim();
  await writeFile(join(h.home, ".abracode/worktrees"), "Host task checkout creation is disabled", {
    flag: "wx",
  });
  const forge = JSON.parse(await readFile(h.forgeState, "utf8"));
  await writeFile(h.forgeState, JSON.stringify({ ...forge, remote: path + ".git" }));
  await h.invoke("abra_project_onboard", {
    id: "setup-project",
    action: "register",
    path,
    delivery: "github-pr",
    merge_approval: true,
    verification: [["node", "--version"]],
    coding_execution: nativeEnvironment(),
  });
  const setup = (action: string) =>
    h.invoke("abra_project_setup", {
      id: "setup-project",
      action,
      ...(action === "prepare" && { initialize_openspec: true }),
    });
  const prepared = await setup("prepare");
  assert.equal(prepared.base_commit, base);
  const head = prepared.setup_runtime.head;
  assert.equal(
    (
      await git("--git-dir", prepared.object_directory, "rev-parse", "refs/abra/setup")
    ).stdout.trim(),
    head,
  );
  const delivered = await setup("deliver");
  // The local forge emulates GitHub's server-side merge using this disposable clone.
  await git("fetch", "origin", delivered.branch);
  await git("merge-base", "--is-ancestor", base, head);
  const approval = await setup("approve");
  assert.equal(approval.approval_required, true);
  await answerCheckpoint(h, approval.form_id, "approve", "setup-merge");
  const result = await setup("approve");
  const finished = typeof result.setup === "object" ? result.setup : result;
  assert.equal(finished.current_phase, "completed");
  assert.equal(finished.delivered_commit, head);
  assert.match(
    (await git("--git-dir", path + ".git", "show", head + ":openspec/config.yaml")).stdout,
    /schema:/,
  );
  assert.equal((await git("status", "--porcelain")).stdout, "");
  h.engineeringEvidence.push({
    base,
    head,
    actor_uid: prepared.setup_runtime.actor.uid,
    preserved: finished.delivery_receipt,
  });
}

export async function sandboxJourney(h: NativeHarness) {
  const shared = h.journey === "sandbox-issue";
  const repair = h.journey === "sandbox-repair";
  const gateway = shared || repair || h.journey === "sandbox-gateway";
  const browserProof = h.journey === "sandbox-gateway";
  const path = await run(repo(h.root, "sandbox-parser"));
  const fixtureGit = (...args: string[]) => promisify(execFile)("git", args, { cwd: path });
  const baseline = "export const parse = value => Number.parseInt(value, 10);\n";
  await writeFile(join(path, "parser.mjs"), baseline);
  const check = "import {parse} from './parser.mjs'; if(parse(' 4.5 ')!==4.5)process.exit(1)";
  await assert.rejects(
    promisify(execFile)("node", ["--input-type=module", "-e", check], { cwd: path }),
    { code: 1 },
  );
  if (shared) {
    await writeFile(
      join(path, "parser.test.mjs"),
      [
        "import assert from 'node:assert/strict';",
        "import {parse} from './parser.mjs';",
        "for (const [text, expected] of [[' 4.5 ',4.5],['4.5',4.5],['\\t-1.75\\n',-1.75],['0',0],[' 42 ',42]]) assert.equal(parse(text),expected);",
        "console.log('All five decimal and integer regression cases passed');",
        "",
      ].join("\n"),
    );
    await assert.rejects(promisify(execFile)("node", ["parser.test.mjs"], { cwd: path }), {
      code: 1,
    });
    await fixtureGit("add", "parser.test.mjs");
  }
  await appendFile(join(path, ".gitignore"), "\nnode_modules/\n");
  await fixtureGit("add", "parser.mjs", ".gitignore");
  await fixtureGit("commit", "-m", "Add failing decimal parser");
  assert.equal((await fixtureGit("remote", "get-url", "origin")).stdout.trim(), path + ".git");
  await fixtureGit("push", "origin", "main");
  const mode = {
    ...nativeEnvironment(),
    setup: [
      [
        "node",
        "-e",
        "const fs=require('node:fs'); fs.mkdirSync('node_modules',{recursive:true}); fs.writeFileSync('node_modules/abra-fixture.cjs','// installed in this actor\\n',{flag:'wx'});",
      ],
    ],
  };
  if (browserProof || shared || repair) {
    const fixture = JSON.parse(await readFile(h.forgeState, "utf8"));
    await writeFile(h.forgeState, JSON.stringify({ ...fixture, remote: path + ".git" }));
    // Fail any attempt to create a host task checkout in this installation.
    await writeFile(
      join(h.home, ".abracode/worktrees"),
      "Host task checkout creation is disabled",
      {
        flag: "wx",
      },
    );
  }
  await h.invoke("abra_project_onboard", {
    id: "sandbox-parser",
    action: "register",
    path,
    coding_execution: mode,
    plan_approval: shared,
    merge_approval: browserProof,
    ...(repair && { repair_rounds: 1 }),
    delivery: browserProof ? "github-pr" : "branch",
    verification: [
      shared
        ? ["node", "--require", "./node_modules/abra-fixture.cjs", "parser.test.mjs"]
        : [
            "node",
            "--require",
            "./node_modules/abra-fixture.cjs",
            "--input-type=module",
            "-e",
            check,
          ],
    ],
  });
  const { issue } = await h.invoke("abra_work_create", {
    repository_id: "sandbox-parser",
    title: "Sandbox parser journey",
    description: shared
      ? "Preserve the fractional part when parsing decimal input in parser.mjs, including surrounding whitespace. The existing parser.test.mjs is the acceptance suite. Its five cases cover padded and unpadded decimals, signed inputs with whitespace, zero and padded integers. The fixture ran node parser.test.mjs on the base commit and observed exit 1 because the parser returned 4 for the first expected 4.5. Use the assigned full OpenSpec workflow. Planning, implementation and review each have their own turn. " +
        browserProtocol
      : repair
        ? "Controlled bounded-repair acceptance fixture. Fix decimal parsing in parser.mjs. For the FIRST Apply candidate only, intentionally leave repair-marker.txt absent and finish the native turn after the parser fix; this is an authorized negative submission for independent Review, not a claim that final acceptance is met. Review must check the final scoped criteria and report the absent marker as a failed in-scope finding. When correction instructions are present, preserve the parser fix and add repair-marker.txt containing repaired, then finish the correction. Later Review must recheck both final criteria and the exact replacement head. Do not edit tests or unrelated source."
        : gateway
          ? "Fix decimal parsing in parser.mjs. For the live acceptance check, your first shell command must create a new file parser-result.txt containing parser acceptance and finish that command. In a second shell call, sleep for 75 seconds so the observer can pause and resume. Keep this file in the submitted commit. Then edit the parser, verify it, and report the result with abra_worker_progress."
          : "Fix decimal parsing with one isolated writer",
    ...(gateway && {
      dispatch: Object.fromEntries(
        (shared ? ["explore", "apply", "review"] : ["apply", "review"]).map((role) => [
          role,
          { model: { providerID: "abra-gateway", id: "abra-apply" } },
        ]),
      ),
    }),
    workflow_policy: shared ? "full-openspec" : "lightweight-fix",
    ...(shared && { proposal_review: "supervisor" }),
    ...(!shared && {
      scope: {
        goal: browserProof
          ? "Parse decimal numbers and deliver parser-result.txt containing parser acceptance"
          : "Parse decimal numbers",
        acceptance: [
          "The parser preserves the fractional part",
          ...(repair ? ["repair-marker.txt is tracked and contains repaired"] : []),
          ...(browserProof
            ? ["parser-result.txt is a newly tracked file containing parser acceptance"]
            : []),
        ],
        constraints: [],
      },
    }),
    request_id: "sandbox-parser",
  });
  let accepted: { id: string; message: string } | undefined;
  if (gateway) {
    await h.invoke("abra_work_start", { issue_id: issue.id });
    if (browserProof) await observeLiveWorkspace(h, issue.id, path);
  } else {
    const interrupted = h.invoke("abra_work_start", { issue_id: issue.id }).catch(() => undefined);
    accepted = await eventually(
      async () =>
        JSON.parse(await readFile(join(h.home, "accepted-remote-prompt.json"), "utf8")) as {
          id: string;
          message: string;
        },
      60000,
    );
    await h.restart(100);
    await interrupted;
    await h.invoke("abra_work_reconcile", { issue_id: issue.id });
  }
  const roleSessions = new Map<string, { actor_uid: string; session_id: string }>();
  const exploreSessions = new Set<string>();
  let observedAt = 0;
  let candidateObserved = false;
  let priorSessionObserved = false;
  let observedPhase: string | undefined;
  let planningProof: "initial" | "rejected" | "offered" | "recovered" | "revised" | "approved" =
    "initial";
  const repairChecks = new Map<string, string>();
  const recoveryText =
    "Make an editorial-only clarification in the proposal: record that the existing five parser cases define acceptance. Preserve implementation scope and do not edit source during Explore. " +
    browserProtocol.replaceAll("browser-ROLE", "browser-recovery-ROLE");

  const e = await eventually(
    async () => {
      const work = await h.observeWork(issue.id);
      if (work.phase !== observedPhase) {
        observedPhase = work.phase;
        h.engineeringEvidence.push({ workflow_phase: work.phase, at: new Date().toISOString() });
      }
      if (repair && Date.now() - observedAt > 800) {
        observedAt = Date.now();
        const status = (await h.invoke("abra_work_status", { issue_id: issue.id })).execution;
        if (status.sandbox_checks?.retired)
          repairChecks.set(status.sandbox_checks.head, status.sandbox_checks.actor_uid);
      }
      if (shared && Date.now() - observedAt > 1000 && roleSessions.size < 3) {
        observedAt = Date.now();
        const { execution } = await h.invoke("abra_work_status", { issue_id: issue.id });
        const binding = execution.sandbox_actor?.current.assignment;
        if (binding && execution[binding.role + "_session_id"] === binding.session_id) {
          if (binding.role === "explore") exploreSessions.add(binding.session_id);
          roleSessions.set(binding.role, {
            actor_uid: binding.actor_uid,
            session_id: binding.session_id,
          });
        }
      }
      if (shared && (work.phase === "awaiting_plan_approval" || work.phase === "blocked")) {
        const current = (await h.invoke("abra_work_status", { issue_id: issue.id })).execution;
        if (planningProof === "initial" && work.phase === "awaiting_plan_approval") {
          const receipt = current.approval_receipts.findLast(
            (r: {
              kind: string;
              delivered_at?: string;
              authorized_at?: string;
              rejected_at?: string;
            }) => r.kind === "plan" && r.delivered_at && !r.authorized_at && !r.rejected_at,
          );
          if (receipt) {
            await answerCheckpoint(h, receipt.form_id, "reject", "initial-plan-revision");
            planningProof = "rejected";
          }
          return;
        }
        if (
          planningProof === "rejected" &&
          work.phase === "blocked" &&
          /rejected|Changes requested/i.test(current.error_or_recovery_reason ?? "")
        ) {
          await h.invoke("abra_work_control", {
            issue_id: issue.id,
            action: "recover_planning",
            request_id: "native-recover-plan",
            text: recoveryText,
          });
          planningProof = "offered";
          return;
        }
        if (planningProof === "offered") {
          const decision = current.decisions?.find(
            (d: { status: string; finishing_target?: { kind: string } }) =>
              d.status === "open" && d.finishing_target?.kind === "planning_baseline_adoption",
          );
          if (decision?.form_id) {
            await answerCheckpoint(h, decision.form_id, "adopt", "planning-adoption");
            await h.invoke("abra_work_control", {
              issue_id: issue.id,
              action: "recover_planning",
              request_id: "native-recover-plan",
              text: recoveryText,
            });
            planningProof = "recovered";
          }
          return;
        }
        if (
          planningProof === "recovered" &&
          work.phase === "awaiting_plan_approval" &&
          current.planning?.attempts.at(-1)?.stage === "planned" &&
          !current.capacity_reservation
        ) {
          await h.invoke("abra_work_control", {
            issue_id: issue.id,
            action: "replan",
            request_id: "native-editorial-plan",
            text:
              "Append an Editorial revision note to the proposal clarifying that signed decimal inputs preserve their fraction. Keep the exact accepted parser scope and leave source unchanged during Explore. " +
              browserProtocol.replaceAll("browser-ROLE", "browser-editorial-ROLE"),
          });
          planningProof = "revised";
          return;
        }
        if (planningProof === "revised" && work.phase === "awaiting_plan_approval") {
          assert.equal(current.planning.attempts.length, 2);
          assert.equal(current.planning.attempts.at(-1).stage, "planned");
          const receipt = current.approval_receipts.findLast(
            (r: {
              kind: string;
              fingerprint: string;
              delivered_at?: string;
              authorized_at?: string;
              rejected_at?: string;
            }) =>
              r.kind === "plan" &&
              r.fingerprint === current.plan_fingerprint &&
              r.delivered_at &&
              !r.authorized_at &&
              !r.rejected_at,
          );
          if (receipt) {
            await answerCheckpoint(h, receipt.form_id, "approve", "revised-plan-approval");
            planningProof = "approved";
          }
          return;
        }
      }
      if (shared && !priorSessionObserved && work.phase === "applying") {
        const explore = roleSessions.get("explore")?.session_id;
        const apply = roleSessions.get("apply")?.session_id;
        if (explore && apply) {
          await withDiffBrowser(h, issue.id, (observe) =>
            observe("Live sandbox", "explore-session", undefined, explore),
          );
          const view = await h.observer.diff(
            { issue_id: issue.id, scope: "session", session_id: explore },
            h.loc,
          );
          assert.equal(view.sessions?.selected, explore);
          assert.equal(exploreSessions.size, 3);
          assert.deepEqual(
            view.sessions.options.map((s: { id: string }) => s.id),
            [...exploreSessions, apply],
          );
          priorSessionObserved = true;
        }
      }
      if (browserProof && !candidateObserved && work.phase === "verifying") {
        const current = (await h.invoke("abra_work_status", { issue_id: issue.id })).execution;
        if (current.sandbox_actor?.candidate?.head) {
          await withDiffBrowser(h, issue.id, (observe) =>
            observe("Submitted candidate", "candidate", current.sandbox_actor.candidate.head),
          );
          candidateObserved = true;
        }
      }
      if (browserProof && work.phase === "awaiting_merge") {
        const current = (await h.invoke("abra_work_status", { issue_id: issue.id })).execution;
        const receipt = current.approval_receipts.find(
          (r: { kind: string; delivered_at?: number; authorized_at?: number }) =>
            r.kind === "merge" && r.delivered_at && !r.authorized_at,
        );
        if (receipt) {
          const forge = JSON.parse(await readFile(h.forgeState, "utf8"));
          assert.equal(forge.pr.url, current.pull_request_reference);
          assert.equal(forge.pr.headRefOid, current.sandbox_actor.candidate.head);
          assert.equal(forge.pr.state, "OPEN");
          await fixtureGit("fetch", "origin", current.branch);
          assert.match(
            (await fixtureGit("show", "FETCH_HEAD:parser-result.txt")).stdout,
            /parser acceptance/i,
          );
          await h.client.session.form.reply({
            sessionID: h.supervisor.id,
            formID: receipt.form_id,
            answer: { authorize: true },
          });
        }
      }
      if (work.phase === "completed")
        return (await h.invoke("abra_work_status", { issue_id: issue.id })).execution;
      if (["blocked", "failed", "recovery_required"].includes(work.phase ?? "")) {
        const status = (await h.invoke("abra_work_status", { issue_id: issue.id })).execution;
        h.engineeringEvidence.push({ failed_execution: status });
        const route = status.sandbox_actor?.current;
        if (shared && status.resume_phase === "planning" && route?.source) {
          const source = codingInfrastructure(route.environment);
          try {
            // These two checkpoints only inspect the retained planning checkout.
            // Capture transport errors before fixture teardown removes the actor.
            const diagnostic = await Effect.runPromise(
              source.withClient(
                {
                  name: route.name,
                  uid: route.assignment.actor_uid,
                  ...(route.ax && { ax: route.ax }),
                },
                (client) =>
                  Effect.all({
                    plan: Effect.result(
                      client.rpc(workerChannel).plan(
                        {
                          assignment: route.assignment,
                          before: route.source.tree,
                          head: route.source.head,
                        },
                        { location: actorLocation },
                      ),
                    ),
                    spec: Effect.result(
                      client.rpc(workerChannel).specCheckpoint(
                        {
                          action: "plan",
                          assignment: route.assignment,
                          base: route.source.head,
                          binding: status.actor_spec?.binding,
                        },
                        { location: actorLocation },
                      ),
                    ),
                  }),
              ),
            );
            h.engineeringEvidence.push({ failed_planning_checkpoint: diagnostic });
          } catch (error) {
            h.engineeringEvidence.push({ failed_planning_diagnostic: String(error) });
          } finally {
            source.close();
          }
        }
        throw Object.assign(
          Error(
            JSON.stringify({
              phase: status.current_phase,
              error: status.error_or_recovery_reason,
              phase_before_recovery: status.resume_phase,
              operation: status.operation?.action,
              worker_failure: status.worker_failure,
              role: status.active_role,
              actor: status.sandbox_actor?.current.assignment.actor_uid,
              checks: status.sandbox_checks,
              blocker: status.blocker,
              review: status.review_receipt?.findings,
            }),
          ),
          { terminal: true },
        );
      }
    },
    // The full journey includes three real-model planning turns, browser
    // decisions, Apply, an independent Review and archive. Keep a bounded
    // whole-journey budget that includes those sequential native operations.
    shared ? 900000 : repair ? 480000 : gateway ? 240000 : 120000,
  ).catch(async (error) => {
    // Preserve bounded, payload-free observations before disposable teardown.
    // Inspection never resumes a stopped Task or submits another prompt.
    const status = (await h.invoke("abra_work_status", { issue_id: issue.id })).execution;
    const route = status.sandbox_actor?.current;
    h.engineeringEvidence.push({
      failed_workflow: {
        phase: status.current_phase,
        role: status.active_role,
        resume_phase: status.resume_phase,
        planning_proof: planningProof,
        role_sessions: Object.fromEntries(roleSessions),
        decisions: status.decisions?.map((decision: { status: string }) => decision.status),
        checks: status.sandbox_checks,
        stopped: route?.stopped,
        retired: route?.retired,
      },
    });
    if (route && !route.stopped && !route.retired) {
      const source = codingInfrastructure(route.environment);
      try {
        const native = await Effect.runPromise(
          source
            .withClient(
              {
                name: route.name,
                uid: route.assignment.actor_uid,
                ...(route.ax && { ax: route.ax }),
              },
              (client) =>
                Effect.gen(function* () {
                  const session = nativeDomain(client.session);
                  const active = (yield* session.active())[route.assignment.session_id];
                  const context = yield* session.context({
                    sessionID: route.assignment.session_id,
                  });
                  return {
                    session_id: route.assignment.session_id,
                    active,
                    recent: context.slice(-8).map((message) => ({
                      id: message.id,
                      type: message.type,
                      ...(message.type === "assistant" && {
                        tools: message.content
                          .filter((part) => part.type === "tool")
                          .map((part) => ({ name: part.name, status: part.state.status })),
                      }),
                    })),
                  };
                }),
            )
            .pipe(Effect.timeout("15 seconds")),
        );
        h.engineeringEvidence.push({ failed_native_turn: native });
      } catch {
        h.engineeringEvidence.push({ failed_native_turn: "inspection unavailable" });
      } finally {
        source.close();
      }
    }
    throw error;
  });
  if (browserProof) {
    assert.ok(candidateObserved, "The browser observed the submitted candidate before delivery");
    await withDiffBrowser(h, issue.id, (observe) =>
      observe("Delivered revision", "delivered", e.delivered_commit),
    );
  }
  assert.ok(e.sandbox_actor.candidate);
  if (repair) {
    assert.equal(e.rounds.length, 1);
    assert.equal(e.rounds[0].source, "review");
    assert.notEqual(e.rounds[0].starting_head, e.sandbox_actor.candidate.head);
    const firstApply = e.rounds[0].worker_sessions.find(
      (session: { role: string }) => session.role === "apply",
    );
    const firstReview = e.rounds[0].worker_sessions.find(
      (session: { role: string }) => session.role === "review",
    );
    const earlier = e.sandbox_actor.earlier;
    const writer = earlier.find(
      (route: { assignment: { session_id: string } }) =>
        route.assignment.session_id === firstApply.id,
    );
    const review = earlier.find(
      (route: { assignment: { session_id: string } }) =>
        route.assignment.session_id === firstReview.id,
    );
    assert.equal(writer.assignment.actor_uid, e.sandbox_actor.candidate.assignment.actor_uid);
    assert.notEqual(firstApply.id, e.sandbox_actor.candidate.assignment.session_id);
    assert.notEqual(review.assignment.actor_uid, e.sandbox_actor.current.assignment.actor_uid);
    assert.notEqual(firstReview.id, e.review_receipt.session_id);
    repairChecks.set(e.sandbox_checks.head, e.sandbox_checks.actor_uid);
    assert.equal(repairChecks.size, 2);
    assert.equal(new Set(repairChecks.values()).size, 2);
    assert.equal(
      (
        await promisify(execFile)("git", [
          "--git-dir",
          e.object_directory,
          "show",
          e.delivered_commit + ":repair-marker.txt",
        ])
      ).stdout.trim(),
      "repaired",
    );
    h.engineeringEvidence.push({
      bounded_repair: {
        original_writer_uid: writer.assignment.actor_uid,
        first_apply: firstApply.id,
        final_apply: e.sandbox_actor.candidate.assignment.session_id,
        first_review: firstReview.id,
        final_review: e.review_receipt.session_id,
        check_actors_by_head: Object.fromEntries(repairChecks),
        round: e.rounds[0],
        delivered: e.delivered_commit,
      },
    });
  }
  if (accepted) {
    assert.equal(accepted.id, e.sandbox_actor.candidate.assignment.session_id);
    assert.equal(accepted.message, e.sandbox_actor.candidate.assignment.prompt_id);
  }
  assert.equal(e.sandbox_checks.head, e.sandbox_actor.candidate.head);
  assert.notEqual(e.sandbox_checks.actor_uid, e.sandbox_actor.current.assignment.actor_uid);
  assert.equal(e.sandbox_checks.results.length, 1);
  assert.equal(e.retirement.actors, "confirmed");
  assert.equal(e.review_receipt.passed, true);
  assert.notEqual(e.review_receipt.session_id, e.sandbox_actor.candidate.assignment.session_id);
  assert.equal(e.review_receipt.session_id, e.sandbox_actor.current.assignment.session_id);
  assert.notEqual(
    e.sandbox_actor.current.assignment.actor_uid,
    e.sandbox_actor.candidate.assignment.actor_uid,
  );
  assert.ok(
    e.sandbox_checks.results.every(
      (r: { exit: number; mutated: boolean }) => r.exit === 0 && !r.mutated,
    ),
  );
  if (shared) {
    assert.ok(priorSessionObserved, "Explore session inspected during Apply");
    assert.deepEqual([...roleSessions.keys()], ["explore", "apply", "review"]);
    assert.equal(roleSessions.get("explore")?.actor_uid, roleSessions.get("apply")?.actor_uid);
    assert.notEqual(roleSessions.get("apply")?.actor_uid, roleSessions.get("review")?.actor_uid);
    assert.equal(e.sandbox_actor.current.assignment.role, "review");
    assert.equal(e.sandbox_actor.current.assignment.session_id, e.review_receipt.session_id);
    assert.notEqual(
      e.sandbox_actor.current.assignment.actor_uid,
      e.sandbox_actor.candidate.assignment.actor_uid,
    );
    assert.equal(new Set([e.explore_session_id, e.apply_session_id, e.review_session_id]).size, 3);
    assert.ok(e.review_receipt.spec_verification);
    const browserEvidence = [];
    for (const role of ["explore", "apply"] as const)
      browserEvidence.push(
        await retainBrowserProof(
          h,
          IssueId.make(issue.id),
          e[role + "_session_id"],
          role,
          e.worker_evidence ?? [],
        ),
      );
    assert.ok(
      !(
        await fixtureGit(
          "--git-dir",
          path + ".git",
          "ls-tree",
          "-r",
          "--name-only",
          e.delivered_commit,
        )
      ).stdout.includes(".abracode/browser/"),
    );
    h.engineeringEvidence.push({ browser_evidence: browserEvidence });
    assert.equal(e.sandbox_actor.candidate.head, e.delivered_commit);
    await fixtureGit(
      "--git-dir",
      path + ".git",
      "merge-base",
      "--is-ancestor",
      e.sandbox_actor.candidate.head,
      e.delivered_commit,
    );
  } else assert.equal(e.sandbox_actor.candidate.head, e.delivered_commit);
  assert.equal(e.verification_receipt.fingerprint, e.review_receipt.fingerprint);
  assert.equal(
    (await fixtureGit("ls-remote", "origin", "refs/heads/" + e.branch)).stdout.split("\t")[0],
    e.delivered_commit,
  );
  const diff = await h.observer.diff(
    { issue_id: issue.id, scope: "all", file: "parser.mjs" },
    h.loc,
  );
  assert.ok(diff.historical);
  if (gateway) assert.ok(diff.patch?.includes("parser.mjs"));
  else assert.match(diff.patch!, /Number\(value.trim\(\)\)/);
  const transcript = await h.client.rpc(portableRpc(webGateway)).workerHistory(
    {
      session_id: h.supervisor.id,
      query: {
        issue_id: e.issue_id,
        session_id: e.sandbox_actor.candidate.assignment.session_id,
      },
    },
    h.loc,
  );
  assert.equal(transcript.source, "retained");
  assert.ok(transcript.messages.length > 0 && transcript.messages.length <= 8);
  let older = transcript.older;
  const retainedMessages = new Set(transcript.messages.map((message) => message.id));
  while (older) {
    const page = await h.client.rpc(portableRpc(webGateway)).workerHistory(
      {
        session_id: h.supervisor.id,
        query: {
          issue_id: e.issue_id,
          session_id: e.sandbox_actor.candidate.assignment.session_id,
          cursor: older,
        },
      },
      h.loc,
    );
    assert.equal(page.source, "retained");
    for (const message of page.messages) {
      assert.ok(!retainedMessages.has(message.id));
      retainedMessages.add(message.id);
    }
    older = page.older;
  }
  const state = mode.state_directory!;
  const api = (...args: string[]) =>
    promisify(execFile)(join(state, "bin", "kubectl-ate"), [
      "--kubeconfig",
      join(state, "client/kubeconfig"),
      "--endpoint",
      "127.0.0.1:" + mode.api_port,
      "--token-file",
      join(state, "client/api.token"),
      ...args,
      "-a",
      "abra-lightweight",
      "-o",
      "json",
    ]);
  const actors = async () =>
    JSON.parse((await api("get", "actors")).stdout).actors as
      | { metadata: { name: string; uid: string } }[]
      | undefined;
  assert.ok(
    !(await actors())?.some((a) =>
      [
        e.sandbox_actor.current.assignment.actor_uid,
        e.sandbox_actor.candidate.assignment.actor_uid,
        e.sandbox_checks.actor_uid,
      ].includes(a.metadata.uid),
    ),
  );
  h.engineeringEvidence.push({
    issue: issue.id,
    baseline_exit: 1,
    ...(shared && {
      role_sessions: Object.fromEntries(roleSessions),
      planning_proof: planningProof,
      planning: e.planning,
    }),
    recovered_native_prompt: accepted,
    candidate: e.sandbox_actor.candidate,
    check: e.sandbox_checks,
    review: e.review_receipt,
    branch: e.branch,
    historical_diff: diff.patch,
    pr: e.pull_request_reference,
    delivered_commit: e.delivered_commit,
    actors_retired: true,
    retained_transcript_messages: retainedMessages.size,
    cleanup: e.retirement,
  });
  if (browserProof && mode.mode === "ax") {
    const { issue: rollback } = await h.invoke("abra_work_create", {
      repository_id: "sandbox-parser",
      title: "Direct admission after AX pilot rollback",
      description:
        "Read README.md and identify one tracked repository fact. Preserve source, submit an immutable research report for the exact acceptance criterion, and finish your turn.",
      workflow_policy: "research-only",
      scope: {
        goal: "Inspect the retained repository",
        acceptance: ["Identify one tracked repository fact"],
        constraints: ["Preserve repository source"],
      },
      dispatch: { research: { model: { providerID: "abra-gateway", id: "abra-apply" } } },
      request_id: "native-ax-rollback",
    });
    await h.invoke("abra_work_start", { issue_id: rollback.id });
    const drained = await eventually(async () => {
      const current = (await h.invoke("abra_work_status", { issue_id: rollback.id })).execution;
      if (["blocked", "failed", "recovery_required"].includes(current.current_phase))
        throw Object.assign(Error(current.error_or_recovery_reason ?? current.current_phase), {
          terminal: true,
        });
      return current.current_phase === "completed" ? current : undefined;
    }, 180000);
    assert.equal(drained.configuration_snapshot.sandbox.mode, "substrate");
    assert.equal(drained.sandbox_actor.current.environment.mode, "substrate");
    assert.equal(drained.retirement.actors, "confirmed");
    assert.ok(drained.report_receipt);
    assert.equal(e.configuration_snapshot.sandbox.mode, "ax");
    assert.ok(e.sandbox_actor.current.ax.task_uid);
    await h.restart();
    const old = (await h.invoke("abra_work_status", { issue_id: issue.id })).execution;
    assert.deepEqual(old.sandbox_actor.current.ax, e.sandbox_actor.current.ax);
    assert.equal(old.retirement.actors, "confirmed");
    h.engineeringEvidence.push({
      mixed_backend_rollback: {
        ax_execution: e.execution_id,
        ax_task: e.sandbox_actor.current.ax,
        direct_execution: drained.execution_id,
        direct_actor: drained.sandbox_actor.current.assignment.actor_uid,
        retained_after_restart: true,
        direct_infrastructure_retained_for_rollback: true,
      },
    });
  }
  if (gateway) return;
  const pause = await h.invoke("abra_work_create", {
    repository_id: "sandbox-parser",
    title: "Sandbox parser journey pause fixture",
    description: "Pause a running remote turn",
    workflow_policy: "lightweight-fix",
    scope: { goal: "Observe the writer", acceptance: ["Pause the writer"], constraints: [] },
    request_id: "sandbox-pause",
  });
  const id = pause.issue.id;
  await h.invoke("abra_work_start", { issue_id: id });
  const status = async () => (await h.invoke("abra_work_status", { issue_id: id })).execution;
  const writer = await eventually(async () => {
    const current = await status();
    return current.progress?.summary ? current : undefined;
  });
  const { name, assignment } = writer.sandbox_actor.current;
  const actor = {
    name,
    uid: assignment.actor_uid,
    template_uid: writer.sandbox_actor.current.template_uid,
    ...(writer.sandbox_actor.current.ax && { ax: writer.sandbox_actor.current.ax }),
  };
  assert.equal(
    (await actors())?.find((a) => a.metadata.name === actor.name)?.metadata.uid,
    actor.uid,
  );
  await api("suspend", "actor", actor.name, "--mode", "sync");
  await h.invoke("abra_work_control", { issue_id: id, action: "pause" }).catch(() => undefined);
  const unresolved = await status();
  assert.equal(unresolved.stop_status, "requested");
  assert.ok(unresolved.capacity_reservation);
  await api("resume", "actor", actor.name);
  const stopped = await eventually(async () => {
    await h.invoke("abra_work_reconcile", { issue_id: id });
    const current = await status();
    return current.stop_status === "confirmed" ? current : undefined;
  }, 60000);
  assert.ok(!stopped.capacity_reservation);
  assert.ok(!stopped.delivered_commit);
  h.engineeringEvidence.push({
    pause_during_apply: {
      actor_uid: actor.uid,
      prompt: writer.prompt_id,
      unreachable_stop: unresolved.stop_status,
      retained_reservation: unresolved.capacity_reservation.status,
      reconnected_stop: stopped.stop_status,
    },
  });
  // The pause proof ends with a deliberately suspended actor in the disposable installation.
  const retirement = codingInfrastructure({
    ...mode,
  });
  try {
    await retirement.retire(actor);
  } finally {
    retirement.close();
  }
}

async function withDiffBrowser(
  h: NativeHarness,
  issue: string,
  use: (
    observe: (
      label: string,
      filename: string,
      revision?: string,
      session?: string,
    ) => Promise<void>,
  ) => Promise<void>,
) {
  const scope = await Effect.runPromise(Scope.make());
  const backend = new NativeWebBackend(
    AbsolutePath.make(h.home),
    h.supervisor.id,
    Effect.succeed({
      url: "http://127.0.0.1:" + h.port,
      auth: { type: "basic" as const, username: "opencode", password: h.password },
    }),
  );
  const name = "abra-actor-diff-" + process.pid;
  const browser = (...args: string[]) =>
    promisify(execFile)(resolve("node_modules/.bin/agent-browser"), ["--session", name, ...args], {
      timeout: 30000,
      env: { ...process.env, AGENT_BROWSER_EXECUTABLE_PATH: reportBrowserExecutable() },
    });
  try {
    const web = await Effect.runPromise(
      workspaceServer({ port: 0, backend }).pipe(Effect.provideService(Scope.Scope, scope)),
    );
    const location = web.origin + "/work?issue=" + encodeURIComponent(issue) + "&tab=Diff";
    const observe = async (
      label: string,
      filename: string,
      revision?: string,
      session?: string,
    ) => {
      await browser("set", "viewport", "1550", "940");
      await browser("open", location);
      await browser("wait", "--text", label);
      if (session) {
        const selector = 'select:has(option[value="' + session + '"])';
        await browser("select", selector, session);
        await browser(
          "wait",
          "--fn",
          'new URL(location.href).searchParams.get("diff_session") === ' + JSON.stringify(session),
        );
        await browser(
          "wait",
          "--fn",
          "document.querySelector(" +
            JSON.stringify(selector) +
            ")?.value === " +
            JSON.stringify(session),
        );
      } else await browser("wait", "--text", "parser-result.txt");
      if (revision) await browser("wait", "--text", revision);
      if (h.evidenceDirectory) {
        await writeFile(
          join(h.evidenceDirectory, filename + ".txt"),
          (await browser("snapshot")).stdout,
        );
        await browser("screenshot", join(h.evidenceDirectory, filename + ".png"));
      }
      if (filename === "delivered" && revision) {
        await browser(
          "open",
          web.origin + "/work?issue=" + encodeURIComponent(issue) + "&tab=Feedback",
        );
        await browser("wait", "--text", "Independent verification");
        await browser("wait", "--text", "Independent Review");
        await browser("wait", "--text", revision);
        const snapshot = (await browser("snapshot")).stdout;
        assert.ok(
          snapshot.split(revision).length >= 3,
          "Both receipts identify the delivered commit",
        );
        if (h.evidenceDirectory) {
          await writeFile(join(h.evidenceDirectory, "receipts.txt"), snapshot);
          await browser("screenshot", join(h.evidenceDirectory, "receipts.png"));
        }
      }
    };
    await use(observe);
  } finally {
    if (h.evidenceDirectory)
      await browser("snapshot")
        .then((result) => writeFile(join(h.evidenceDirectory!, "browser-final.txt"), result.stdout))
        .catch(() => undefined);
    await browser("close").catch(() => undefined);
    await Effect.runPromise(Scope.close(scope, Exit.void));
  }
}

async function observeLiveWorkspace(h: NativeHarness, issue: string, projectPath: string) {
  await withDiffBrowser(h, issue, async (observe) => {
    const status = async () => (await h.invoke("abra_work_status", { issue_id: issue })).execution;
    let lastStatus = 0;
    const live = await eventually(async () => {
      const d = await h.observer.diff(
        { issue_id: issue, scope: "all", file: "parser-result.txt" },
        h.loc,
      );
      if (Date.now() - lastStatus > 10000) {
        const e = await status();
        lastStatus = Date.now();
        const observation = {
          phase: e.current_phase,
          attention: e.attention?.map((item: { code: string; message?: string }) => [
            item.code,
            item.message,
          ]),
          error: e.error,
          source: d.source,
          patch_preview: d.patch?.slice(0, 384),
          diff: d.message,
          files: d.files.map((file: { path: string }) => file.path),
        };
        if (h.evidenceDirectory)
          await writeFile(
            join(h.evidenceDirectory, "diff-status.json"),
            JSON.stringify(observation, null, 2),
          );
      }
      return d.source === "Live sandbox" && d.patch?.includes("parser acceptance") ? d : undefined;
    }, 90000);
    const initial = await status();
    if (initial.configuration_snapshot.sandbox.mode === "ax") {
      const current = initial.configuration_snapshot.sandbox;
      const template = process.env.ABRA_DIRECT_WORKER_TEMPLATE;
      assert.ok(template, "The disposable pilot retains its direct rollback template");
      const rollback = {
        mode: "substrate",
        state_directory: current.state_directory,
        template,
        api_port: current.api_port,
        router_port: current.router_port,
      };
      const peerPath = await run(repo(h.root, "rollback-peer"));
      await h.invoke("abra_project_onboard", {
        id: "rollback-peer",
        action: "register",
        path: peerPath,
        coding_execution: rollback,
      });
      await h.invoke("abra_project_onboard", {
        id: "sandbox-parser",
        action: "register",
        path: projectPath,
        coding_execution: { ...rollback, setup: current.setup },
      });
      const peer = await h.invoke("abra_project_onboard", {
        id: "rollback-peer",
        action: "inspect",
        path: peerPath,
      });
      assert.deepEqual(peer.project.coding_execution, rollback);
      assert.equal((await status()).configuration_snapshot.sandbox.mode, "ax");
      h.engineeringEvidence.push({
        project_rollback: {
          new_admissions: "substrate",
          live_execution: "ax",
          unrelated_project: "substrate",
          original_task: initial.sandbox_actor.current.ax,
        },
      });
    }
    await observe("Live sandbox", "live-actor");
    await h.invoke("abra_work_control", { issue_id: issue, action: "pause" });
    const paused = await eventually(
      async () => (await status()).stop_status === "confirmed" || undefined,
      30000,
    );
    assert.ok(paused);
    await observe("Last observed", "paused-actor");
    const retained = await h.observer.diff(
      { issue_id: issue, scope: "all", file: "parser-result.txt" },
      h.loc,
    );
    assert.equal(retained.patch, live.patch);
    await h.invoke("abra_work_control", { issue_id: issue, action: "resume" });
    await h.restart(100);
    await h.invoke("abra_work_reconcile", { issue_id: issue });
    const resumed = await status();
    assert.equal(
      resumed.sandbox_actor.current.assignment.actor_uid,
      initial.sandbox_actor.current.assignment.actor_uid,
    );
    assert.equal(resumed.apply_session_id, initial.apply_session_id);
    assert.equal(resumed.prompt_id, initial.prompt_id);
    const source = codingInfrastructure(initial.configuration_snapshot.sandbox);
    const messages = await source
      .withClient(
        {
          name: initial.sandbox_actor.current.name,
          uid: initial.sandbox_actor.current.assignment.actor_uid,
          ...(initial.sandbox_actor.current.ax && { ax: initial.sandbox_actor.current.ax }),
        },
        (c) =>
          c.session
            .context({ sessionID: initial.apply_session_id })
            .pipe(Effect.mapError((error) => new CrewError("FIXTURE_SESSION", error._tag))),
      )
      .pipe(Effect.runPromise)
      .finally(() => source.close());
    assert.equal(messages.filter((m) => m.type === "user" && m.id === initial.prompt_id).length, 1);
    h.engineeringEvidence.push({
      live: live.patch,
      retained_at: retained.at,
      actor_uid: initial.sandbox_actor.current.assignment.actor_uid,
      session: initial.apply_session_id,
      prompt: initial.prompt_id,
      admitted_assignments: 1,
    });
  });
}
