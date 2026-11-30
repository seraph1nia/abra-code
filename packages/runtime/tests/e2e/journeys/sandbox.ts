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
import { Substrate } from "../../../src/sandbox/substrate.ts";
import type { NativeHarness } from "../native-harness.ts";
import { webGateway } from "../../../src/web/protocol.ts";
import { portableRpc } from "../../helpers/portable-rpc.ts";
import { eventually } from "../native-timing.ts";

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
  await h.invoke("abra_project_onboard", {
    id: "setup-project",
    action: "register",
    path,
    delivery: "branch",
    verification: [["node", "--version"]],
    coding_execution: {
      mode: "substrate",
      state_directory: process.env.ABRA_SANDBOX_STATE,
      template: process.env.ABRA_WORKER_TEMPLATE,
      api_port: Number(process.env.ABRA_API_PORT ?? 18443),
      router_port: Number(process.env.ABRA_ROUTER_PORT ?? 18444),
    },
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
  await setup("deliver");
  const finished = await setup("finish");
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
  const gateway = shared || h.journey === "sandbox-gateway";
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
    mode: "substrate",
    setup: [
      [
        "node",
        "-e",
        "const fs=require('node:fs'); fs.mkdirSync('node_modules',{recursive:true}); fs.writeFileSync('node_modules/abra-fixture.cjs','// installed in this actor\\n',{flag:'wx'});",
      ],
    ],
    state_directory: process.env.ABRA_SANDBOX_STATE,
    template: process.env.ABRA_WORKER_TEMPLATE,
    api_port: Number(process.env.ABRA_API_PORT ?? 18443),
    router_port: Number(process.env.ABRA_ROUTER_PORT ?? 18444),
  };
  if (browserProof || shared) {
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
    plan_approval: false,
    merge_approval: browserProof,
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
    ...(!shared && {
      scope: {
        goal: browserProof
          ? "Parse decimal numbers and deliver parser-result.txt containing parser acceptance"
          : "Parse decimal numbers",
        acceptance: [
          "The parser preserves the fractional part",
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
    if (browserProof) await observeLiveWorkspace(h, issue.id);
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
  let observedAt = 0;
  let candidateObserved = false;
  let priorSessionObserved = false;
  const e = await eventually(
    async () => {
      const work = await h.observeWork(issue.id);
      if (shared && Date.now() - observedAt > 1000 && roleSessions.size < 3) {
        observedAt = Date.now();
        const { execution } = await h.invoke("abra_work_status", { issue_id: issue.id });
        const binding = execution.sandbox_actor?.current.assignment;
        if (binding && execution[binding.role + "_session_id"] === binding.session_id)
          roleSessions.set(binding.role, {
            actor_uid: binding.actor_uid,
            session_id: binding.session_id,
          });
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
          assert.deepEqual(
            view.sessions.options.map((s: { id: string }) => s.id),
            [explore, apply],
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
    shared ? 540000 : gateway ? 240000 : 120000,
  );
  if (browserProof) {
    assert.ok(candidateObserved, "The browser observed the submitted candidate before delivery");
    await withDiffBrowser(h, issue.id, (observe) =>
      observe("Delivered revision", "delivered", e.delivered_commit),
    );
  }
  assert.ok(e.sandbox_actor.candidate);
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
    ...(shared && { role_sessions: Object.fromEntries(roleSessions) }),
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
  const retirement = new Substrate({
    ...mode,
    mode: "substrate",
    state_directory: AbsolutePath.make(state),
    template: mode.template!,
  });
  try {
    await retirement.retire({ name: actor.name, uid: actor.uid, template_uid: actor.template_uid });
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

async function observeLiveWorkspace(h: NativeHarness, issue: string) {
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
    const source = new Substrate(initial.configuration_snapshot.sandbox);
    const messages = await source
      .withClient(
        {
          name: initial.sandbox_actor.current.name,
          uid: initial.sandbox_actor.current.assignment.actor_uid,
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
